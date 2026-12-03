/**
 * The golden made from an environment image: one box from the image, stopped,
 * whose snapshot overlay workspaces start from. Its goldens keep 3 apart.
 */
import { GOLDEN_BOX_VCPUS } from "@superset/shared/billing";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import { pruneGoldens } from "@superset/trpc/lib/sandbox/environment-build/prune";
import {
	failBuild,
	startImageBuild,
	succeedImageBuild,
} from "@superset/trpc/lib/sandbox/environment-build/store";
import {
	deleteSandbox,
	waitForStopSnapshot,
} from "@superset/trpc/lib/sandbox/vercel";
import { Sandbox } from "@vercel/sandbox";
import { buildEnvironmentImage } from "./environment-image";

export const IMAGE_GOLDEN_REGION = "sfo1";
/** A pushed image is `preparing` until the registry is done, and a create answers 409 until then. */
const READY_WAIT_MS = 20 * 60_000;
const READY_POLL_MS = 15_000;

type Credentials = { token: string; teamId: string; projectId: string };

function notReady(error: unknown): boolean {
	return /409|image_not_ready/.test(String(error));
}

/** Creates the box once the image is ready, stops it, and returns the snapshot its stop took. */
export async function createImageGolden(args: {
	name: string;
	image: string;
	credentials: Credentials;
	sleep?: (ms: number) => Promise<void>;
}): Promise<string> {
	const sleep =
		args.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	const deadline = Date.now() + READY_WAIT_MS;
	for (;;) {
		try {
			const box = await Sandbox.create({
				...args.credentials,
				name: args.name,
				image: args.image,
				region: IMAGE_GOLDEN_REGION,
				persistent: true,
				snapshotExpiration: 0,
				timeout: 10 * 60_000,
				resources: { vcpus: GOLDEN_BOX_VCPUS },
			});
			await box.stop();
			return await waitForStopSnapshot(args.name, undefined);
		} catch (error) {
			if (!notReady(error) || Date.now() > deadline) throw error;
			await sleep(READY_POLL_MS);
		}
	}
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
			credentials: Credentials;
			log: (line: string) => void;
		},
): Promise<void> {
	const buildId = await startImageBuild(args);
	try {
		const digest = await buildEnvironmentImage(args);
		const snapshotId = await createImageGolden({
			name: args.golden,
			image: `${SANDBOX_IMAGE_NAME}@${digest}`,
			credentials: args.credentials,
		});
		await succeedImageBuild(buildId, {
			goldenRef: args.golden,
			imageDigest: digest,
			goldenSnapshotId: snapshotId,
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
