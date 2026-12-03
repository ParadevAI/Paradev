import { deleteDrive, deleteSandbox } from "../vercel";
import { KEPT_GOLDENS } from "./limits";
import { goldensToDelete } from "./policy";
import {
	markGoldenDeleted,
	markTemplateDeleted,
	undeletedGoldens,
	undeletedTemplates,
} from "./store";

/** Deletes the goldens the environment no longer keeps for restore. */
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

/** Deletes the template drives past the newest `KEPT_GOLDENS`; a fork does not need its template. */
export async function pruneTemplates(environmentId: string): Promise<void> {
	const stale = (await undeletedTemplates(environmentId)).slice(KEPT_GOLDENS);
	for (const template of stale) {
		try {
			if (await deleteDrive(template.templateDrive)) {
				await markTemplateDeleted(template.id);
			}
		} catch (error) {
			console.error(
				`[environment-build] could not delete old template ${template.templateDrive} of ${environmentId}`,
				error,
			);
		}
	}
}
