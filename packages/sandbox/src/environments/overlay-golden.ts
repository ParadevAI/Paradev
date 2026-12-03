/**
 * The overlay golden: a box provisioned from the environment image with no
 * workspace drive and no overlay, booted on the release's bundle, stripped of
 * its identity and stopped. Its snapshot is the overlay's lower layer. The
 * release keeps 3 of them apart from the environment's own goldens.
 */
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import type { pruneGoldens } from "@superset/trpc/lib/sandbox/environment-build/prune";
import type * as store from "@superset/trpc/lib/sandbox/environment-build/store";
import type * as vercel from "@superset/trpc/lib/sandbox/vercel";
import type { buildEnvironmentImage } from "./environment-image";

/** Passed in, so this module loads neither the API's environment nor the database. */
export type OverlayGoldenSteps = Pick<
	typeof store,
	"startImageBuild" | "succeedImageBuild" | "failBuild"
> &
	Pick<typeof vercel, "bootGolden" | "deleteSandbox"> & {
		pruneGoldens: typeof pruneGoldens;
		buildEnvironmentImage: typeof buildEnvironmentImage;
	};

/**
 * Builds the environment image, boots its overlay golden and records both on
 * a `release` build. A failure fails the build and deletes the golden box;
 * the environment's own golden is never touched.
 */
export async function releaseOverlayGolden(
	args: Parameters<typeof store.startImageBuild>[0] &
		Parameters<typeof buildEnvironmentImage>[0] & {
			golden: string;
			region: string;
			bundleSha: string;
			claimFor: (image: string) => Promise<vercel.SandboxClaim>;
			deletesAllowed: boolean;
			log: (line: string) => void;
		},
	{
		startImageBuild,
		succeedImageBuild,
		failBuild,
		bootGolden,
		deleteSandbox,
		pruneGoldens,
		buildEnvironmentImage,
	}: OverlayGoldenSteps,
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
