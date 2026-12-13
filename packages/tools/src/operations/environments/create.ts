import {
	SANDBOX_REGION_IDS,
	type SandboxRegionId,
} from "@superset/shared/sandbox/regions";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { environmentLimitHint } from "./lib/environment-limit-hint";
import { scopeInput } from "./shared-inputs";

export const environmentsCreate = defineOperation({
	name: "environments_create",
	cli: ["environments", "create"],
	title: "Create environment",
	description:
		"Create an environment for cloud workspaces to start from, on repositories connected to the organization (see environments_repos). Returns the new environment. Its first build starts on its own; follow it with environments_builds.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		name: z.string().min(1).max(100).describe("Environment name."),
		repos: z
			.array(z.string().min(1))
			.min(1)
			.describe("Repositories as owner/name, from environments_repos."),
		primaryRepo: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Repository a workspace opens on and whose Paradev config runs. Default: the first of `repos`.",
			),
		scope: scopeInput
			.optional()
			.describe("Who can use it. Default: organization."),
		region: z
			.string()
			.optional()
			.describe(
				`Where its workspaces run: one of ${SANDBOX_REGION_IDS.join(", ")}. Default: the region nearest the caller.`,
			),
	}),
	async run(input, ctx) {
		const region = input.region as SandboxRegionId | undefined;
		if (region && !SANDBOX_REGION_IDS.includes(region)) {
			throw new ToolError(
				`Unknown region ${region}`,
				`Regions: ${SANDBOX_REGION_IDS.join(", ")}`,
			);
		}
		const connected = await ctx.api.integration.github.listRepositories.query({
			organizationId: ctx.organizationId,
		});
		const repositoryId = (fullName: string) => {
			const match = connected.find(
				(repo) => repo.fullName.toLowerCase() === fullName.toLowerCase(),
			);
			if (!match) {
				throw new ToolError(
					`${fullName} is not connected to this organization`,
					"See what is connected with: paradev environments repos",
				);
			}
			return match.id;
		};
		const [firstRepositoryId, ...otherRepositoryIds] =
			input.repos.map(repositoryId);
		if (!firstRepositoryId) throw new ToolError("Pass at least one repository");
		const created = await ctx.api.environment.create
			.mutate({
				organizationId: ctx.organizationId,
				name: input.name,
				repositoryIds: [firstRepositoryId, ...otherRepositoryIds],
				primaryRepositoryId: input.primaryRepo
					? repositoryId(input.primaryRepo)
					: firstRepositoryId,
				scope: input.scope,
				region,
			})
			.catch(environmentLimitHint);
		return ctx.api.environment.get.query({ id: created.id });
	},
	summary(environment) {
		return `Created ${environment.name} (${environment.id}) in ${environment.region}`;
	},
});
