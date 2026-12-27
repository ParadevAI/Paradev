import { z } from "zod";
import { defineOperation } from "../../operation";
import { resolveEnvironment } from "./lib/resolve-environment";
import { environmentIdInput } from "./shared-inputs";

export const environmentsRestore = defineOperation({
	name: "environments_restore",
	cli: ["environments", "restore"],
	title: "Restore environment build",
	description:
		"Make an earlier build's snapshot the one new workspaces start from, without building. Only builds environments_builds marks restorable qualify. Returns the build.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: environmentIdInput,
		buildId: z.string().min(1).describe("Build ID, from environments_builds."),
	}),
	async run(input, ctx) {
		const { id } = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		return ctx.api.environment.restore.mutate({
			environmentId: id,
			buildId: input.buildId,
		});
	},
	summary(build) {
		return `Restored build ${build.id}; new workspaces start from it`;
	},
});
