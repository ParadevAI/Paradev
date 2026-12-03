/**
 * The golden made from an environment image: a box provisioned from the image
 * with no workspace drive and no overlay, booted on the release's bundle,
 * stripped of its identity and stopped. Its snapshot is the overlay's lower
 * layer. These goldens keep 3 apart from the environment's own.
 */
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import { SANDBOX_PATHS } from "@superset/shared/sandbox/contract";
import { pruneGoldens } from "@superset/trpc/lib/sandbox/environment-build/prune";
import {
	failBuild,
	startImageBuild,
	succeedImageBuild,
} from "@superset/trpc/lib/sandbox/environment-build/store";
import {
	deleteSandbox,
	provisionSandbox,
	type SandboxClaim,
	stopAndSnapshot,
	stripWorkspaceIdentity,
	wakeSandbox,
} from "@superset/trpc/lib/sandbox/vercel";
import { Sandbox } from "@vercel/sandbox";
import { buildEnvironmentImage } from "./environment-image";

/** A pushed image is `preparing` until the registry is done, and a create answers 409 until then. */
const READY_WAIT_MS = 20 * 60_000;
const READY_POLL_MS = 15_000;

type Credentials = { token: string; teamId: string; projectId: string };

/** 409 while the registry prepares the image; a failed optimization is final. */
function stillPreparing(error: unknown): boolean {
	const message = String(error);
	return /409/.test(message) && !/optimization failed/i.test(message);
}

/** Provisions the box once the image is ready, boots it, and returns the snapshot its stop took. */
export async function createImageGolden(args: {
	name: string;
	image: string;
	region: string;
	claim: SandboxClaim;
	credentials: Credentials;
	sleep?: (ms: number) => Promise<void>;
}): Promise<string> {
	const sleep =
		args.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	const deadline = Date.now() + READY_WAIT_MS;
	const environment = {
		sourceKind: "image" as const,
		sourceRef: args.image,
		region: args.region,
	};
	for (;;) {
		try {
			await provisionSandbox({
				name: args.name,
				kind: "environment",
				environment,
				claim: args.claim,
			});
			break;
		} catch (error) {
			if (!stillPreparing(error) || Date.now() > deadline) throw error;
			await sleep(READY_POLL_MS);
		}
	}
	await wakeSandbox({ providerSandboxId: args.name, claim: args.claim });
	const box = await Sandbox.get({ ...args.credentials, name: args.name });
	const ready = await box.runCommand("bash", [
		"-c",
		`for i in $(seq 1 600); do [ -f ${SANDBOX_PATHS.run}/checkout.ready ] && exit 0; sleep 1; done; exit 1`,
	]);
	if (ready.exitCode !== 0)
		throw new Error("the checkout never reported ready");
	await stripWorkspaceIdentity(box);
	await stopAndSnapshot(args.name);
	const stopped = await Sandbox.get({ ...args.credentials, name: args.name });
	if (!stopped.currentSnapshotId) throw new Error("the stop took no snapshot");
	return stopped.currentSnapshotId;
}

/**
 * Builds the image of `checkout` FROM the base `baseTag` names, makes its
 * golden and records both on a `release` build. A failure fails the build
 * and deletes the golden box; the environment's own golden is never touched.
 */
export async function releaseImageGolden(
	args: Parameters<typeof startImageBuild>[0] &
		Parameters<typeof buildEnvironmentImage>[0] & {
			golden: string;
			region: string;
			bundleSha: string;
			claimFor: (image: string) => Promise<SandboxClaim>;
			credentials: Credentials;
			log: (line: string) => void;
		},
): Promise<void> {
	const buildId = await startImageBuild(args);
	try {
		const digest = await buildEnvironmentImage(args);
		const image = `${SANDBOX_IMAGE_NAME}@${digest}`;
		const snapshotId = await createImageGolden({
			name: args.golden,
			image,
			region: args.region,
			claim: await args.claimFor(image),
			credentials: args.credentials,
		});
		await succeedImageBuild(buildId, {
			goldenRef: args.golden,
			imageDigest: digest,
			goldenSnapshotId: snapshotId,
			bundleSha: args.bundleSha,
		});
		args.log(`image golden: ${args.golden} from ${digest}, ${snapshotId}`);
	} catch (error) {
		await failBuild(buildId, String(error).slice(0, 2000));
		await deleteSandbox(args.golden).catch(() => {});
		throw error;
	}
	await pruneGoldens(
		{ id: args.environmentId, sourceRef: args.golden },
		`release ${buildId}`,
		true,
	);
}
