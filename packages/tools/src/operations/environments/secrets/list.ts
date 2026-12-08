import { reservedKeyReason } from "@superset/shared/environment-secrets";
import { z } from "zod";
import { defineOperation } from "../../../operation";
import { resolveEnvironment } from "../lib/resolve-environment";
import { optionalEnvironmentIdInput } from "../shared-inputs";

export const environmentsSecretsList = defineOperation({
	name: "environments_secrets_list",
	cli: ["environments", "secrets", "list"],
	title: "List environment variables",
	description:
		"List the variables an environment gives its cloud workspaces: name, visibility (secret or visible), last update, and `ignoredReason` when the sandbox owns the name and does not pass it to workspaces. Values are never returned.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({ environmentId: optionalEnvironmentIdInput }),
	async run(input, ctx) {
		const environment = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		const rows = await ctx.api.environment.secrets.list.query({
			environmentId: environment.id,
		});
		return {
			environment: { id: environment.id, name: environment.name },
			secrets: rows.map((row) => ({
				key: row.key,
				visibility: row.sensitive ? "secret" : "visible",
				updatedAt: new Date(row.updatedAt).toISOString(),
				ignoredReason: reservedKeyReason(row.key),
			})),
		};
	},
});
