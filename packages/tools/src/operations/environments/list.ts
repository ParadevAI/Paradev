import { startableCloudEnvironments } from "@superset/shared/cloud-environments";
import { z } from "zod";
import { defineOperation } from "../../operation";

export const environmentsList = defineOperation({
	name: "environments_list",
	cli: ["environments", "list"],
	title: "List environments",
	description:
		"List the organization's environments: what a cloud workspace starts from (its repositories, variables and a snapshot of a set-up box). Each row has its id, name, region, scope, repositories and config. An environment with no repositories cannot start a workspace.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({}),
	async run(_input, ctx) {
		return ctx.api.environment.list.query({
			organizationId: ctx.organizationId,
		});
	},
	summary(environments) {
		const startable = new Set(
			startableCloudEnvironments(environments).map((row) => row.id),
		);
		return (
			environments
				.map((row) =>
					[
						row.id,
						row.name,
						row.region,
						row.repositories.map((repo) => repo.fullName).join(", ") ||
							"no repositories — cannot start a workspace",
						startable.has(row.id) ? "" : "(unusable)",
					]
						.filter(Boolean)
						.join("  "),
				)
				.join("\n") || "No environments in this organization"
		);
	},
});
