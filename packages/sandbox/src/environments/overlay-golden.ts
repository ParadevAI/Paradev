/**
 * The overlay golden: a box provisioned from the environment image with no
 * workspace drive and no overlay, booted on the release's bundle, stripped of
 * its identity and stopped. Its snapshot is the overlay's lower layer. The
 * release keeps 3 of them apart from the environment's own goldens.
 */
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import { pruneGoldens } from "@superset/trpc/lib/sandbox/environment-build/prune";
import {
	failBuild,
	startImageBuild,
	succeedImageBuild,
} from "@superset/trpc/lib/sandbox/environment-build/store";
import {
	bootGolden,
	deleteSandbox,
	type SandboxClaim,
} from "@superset/trpc/lib/sandbox/vercel";
import { buildEnvironmentImage } from "./environment-image";

/**
 * Builds the environment image, boots its overlay golden and records both on
 * a `release` build. A failure fails the build and deletes the golden box;
 * the environment's own golden is never touched.
 */
export async function releaseOverlayGolden(
	args: Parameters<typeof startImageBuild>[0] &
		Parameters<typeof buildEnvironmentImage>[0] & {
			golden: string;
			region: string;
			bundleSha: string;
			claimFor: (image: string) => Promise<SandboxClaim>;
			deletesAllowed: boolean;
			log: (line: string) => void;
		},
): Promise<void> {
	const buildId = await startImageBuild(args);
	try {
		const digest = await buildEnvironmentImage(args);
		const image = `${SANDBOX_IMAGE_NAME}@${digest}`;
		const snapshotId = await bootGolden({
			name: args.golden,
			environment: {
				sourceKind: "image",
				sourceRef: image,
				region: args.region,
			},
			claim: await args.claimFor(image),
		});
		await succeedImageBuild(buildId, {
			goldenRef: args.golden,
			imageDigest: digest,
			goldenSnapshotId: snapshotId,
			bundleSha: args.bundleSha,
		});
		args.log(`overlay golden: ${args.golden} from ${digest}, ${snapshotId}`);
	} catch (error) {
		await failBuild(buildId, String(error).slice(0, 2000));
		await deleteSandbox(args.golden, { madeByCaller: true }).catch(() => {});
		throw error;
	}
	await pruneGoldens(
		{ id: args.environmentId, sourceRef: args.golden },
		{ overlay: true, deletesAllowed: args.deletesAllowed },
	);
}
