import { deleteSandbox } from "../vercel";
import { goldensToDelete } from "./policy";
import { markGoldenDeleted, undeletedGoldens } from "./store";

/**
 * Deletes the goldens the environment no longer keeps. `sourceRef` is the
 * active golden of the pool: the environment's own, or the newest overlay
 * golden. `deletesAllowed` deletes outside a production deployment.
 */
export async function pruneGoldens(
	environment: { id: string; sourceRef: string },
	{
		overlay = false,
		deletesAllowed = false,
	}: { overlay?: boolean; deletesAllowed?: boolean } = {},
): Promise<void> {
	const stale = goldensToDelete(
		await undeletedGoldens(environment.id, { overlay }),
		environment.sourceRef,
	);
	for (const golden of stale) {
		try {
			if (
				await deleteSandbox(golden.goldenRef, { madeByCaller: deletesAllowed })
			) {
				await markGoldenDeleted(golden.id);
			}
		} catch (error) {
			console.error(
				`[environment-build] could not delete old golden ${golden.goldenRef} of ${environment.id}`,
				error,
			);
		}
	}
}
