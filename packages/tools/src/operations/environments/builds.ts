import { z } from "zod";
import { defineOperation } from "../../operation";
import { resolveEnvironment } from "./lib/resolve-environment";
import { environmentIdInput } from "./shared-inputs";

export const environmentsBuilds = defineOperation({
	name: "environments_builds",
	cli: ["environments", "builds"],
	title: "List environment builds",
	description:
		"List an environment's builds, newest first: id, status (running, succeeded, failed), trigger, start time, commit, error, and whether it is the active snapshot or one environments_restore can bring back.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: environmentIdInput,
		limit: z
			.number()
			.int()
			.min(1)
			.max(100)
			.default(20)
			.describe("How many builds to return. Default 20."),
	}),
	async run(input, ctx) {
		const { id } = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		const { builds } = await ctx.api.environment.builds.query({
			environmentId: id,
			limit: input.limit,
		});
		return builds;
	},
	summary(builds) {
		return (
			builds
				.map((build) =>
					[
						build.id,
						build.status,
						build.trigger,
						new Date(build.startedAt).toISOString(),
						build.commitSha?.slice(0, 7) ?? "",
						build.active ? "(active)" : build.restorable ? "(restorable)" : "",
						build.status === "failed" && build.error
							? `\n    ${build.error.split("\n")[0]}`
							: "",
					]
						.filter(Boolean)
						.join("  "),
				)
				.join("\n") || "No builds yet"
		);
	},
});
