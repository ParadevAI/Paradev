import { deleteDrive, deleteSandbox } from "../vercel";
import { templateBoxName } from "./environment-build";
import { goldensToDelete } from "./policy";
import {
	markGoldenDeleted,
	markTemplateDeleted,
	undeletedGoldens,
} from "./store";

export async function pruneGoldens(environment: {
	id: string;
	sourceKind: string;
	sourceRef: string;
}): Promise<void> {
	const goldens = await undeletedGoldens(environment.id);
	const active =
		environment.sourceKind === "fork"
			? environment.sourceRef
			: (goldens[0]?.goldenRef ?? environment.sourceRef);
	const stale = goldensToDelete(goldens, active);
	for (const golden of stale) {
		try {
			if (golden.templateOnly) {
				if (await deleteDrive(golden.goldenRef)) {
					await markTemplateDeleted(golden.id);
				}
				continue;
			}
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
