import { z } from "zod";
import { defineOperation } from "../../operation";
import { waitTimeoutInput } from "../wait-timeout";
import { resolveEnvironment } from "./lib/resolve-environment";
import { waitForBuild } from "./lib/wait-for-build";
import { environmentIdInput } from "./shared-inputs";

export const environmentsRebuild = defineOperation({
	name: "environments_rebuild",
	cli: ["environments", "rebuild"],
	title: "Rebuild environment",
	description:
		"Build an environment's snapshot again from its config's [install]. New workspaces keep starting from the current snapshot until the build succeeds. Returns the build; without `wait`, follow it with environments_builds. With `wait`, returns once it succeeds and fails with the build's error if it fails, or when `timeoutSeconds` passes first (the build keeps running).",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		environmentId: environmentIdInput,
		wait: z
			.boolean()
			.optional()
			.describe("Wait for the build to finish. Default false."),
		timeoutSeconds: waitTimeoutInput,
	}),
	async run(input, ctx) {
		const { id } = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		const build = await ctx.api.environment.rebuild.mutate({
			environmentId: id,
		});
		if (!input.wait) return build;
		return waitForBuild({
			api: ctx.api,
			environmentId: id,
			buildId: build.id,
			timeoutMs: input.timeoutSeconds * 1000,
			signal: ctx.signal,
		});
	},
	summary(build, input) {
		return input.wait
			? `Build ${build.id} succeeded; new workspaces start from it`
			: `Build ${build.id} started`;
	},
});
