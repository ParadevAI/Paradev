import { deleteSandbox } from "../vercel";
import { goldensToDelete } from "./policy";
import { markGoldenDeleted, pinnedGoldenRefs, undeletedGoldens } from "./store";

/**
 * Deletes the goldens the environment no longer keeps. `sourceRef` is the
 * active golden of the pool: the environment's own, or the newest from its image.
 */
export async function pruneGoldens(
	environment: { id: string; sourceRef: string },
	fromImage = false,
): Promise<void> {
	const stale = goldensToDelete(
		await undeletedGoldens(environment.id, fromImage),
		environment.sourceRef,
		await pinnedGoldenRefs(environment.id),
	);
	for (const golden of stale) {
		try {
			if (await deleteSandbox(golden.goldenRef)) {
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
