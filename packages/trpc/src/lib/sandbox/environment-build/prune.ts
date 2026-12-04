import { deleteDrive, deleteSandbox } from "../vercel";
import { templateBoxName } from "./environment-build";
import { goldensToDelete } from "./policy";
import {
	markGoldenDeleted,
	markTemplateDeleted,
	undeletedGoldens,
} from "./store";

/** Deletes the goldens the environment no longer keeps for restore, and their templates. */
export async function pruneGoldens(environment: {
	id: string;
	sourceRef: string;
}): Promise<void> {
	const stale = goldensToDelete(
		await undeletedGoldens(environment.id),
		environment.sourceRef,
	);
	for (const golden of stale) {
		try {
			if (!(await deleteSandbox(golden.goldenRef))) continue;
			await markGoldenDeleted(golden.id);
			if (!golden.templateDrive) continue;
			await deleteSandbox(templateBoxName(golden.id));
			if (await deleteDrive(golden.templateDrive)) {
				await markTemplateDeleted(golden.id);
			}
		} catch (error) {
			console.error(
				`[environment-build] could not delete old golden ${golden.goldenRef} of ${environment.id}`,
				error,
			);
		}
	}
}
