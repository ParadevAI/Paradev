import { z } from "zod";
import { defineOperation } from "../../operation";
import { resolveEnvironment } from "./lib/resolve-environment";
import { environmentIdInput } from "./shared-inputs";

export const environmentsArchive = defineOperation({
	name: "environments_archive",
	cli: ["environments", "archive"],
	title: "Archive environment",
	description:
		"Archive an environment. Its snapshot is deleted and no new workspace can start from it. This cannot be undone: ask the user before you call it, then pass `confirm: true`.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: environmentIdInput,
		confirm: z
			.literal(true)
			.describe("Must be true, after the user agreed to archive it."),
	}),
	async run(input, ctx) {
		const environment = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		await ctx.api.environment.archive.mutate({ id: environment.id });
		return { id: environment.id, name: environment.name, archived: true };
	},
	summary(output) {
		return `Archived ${output.name}`;
	},
});
