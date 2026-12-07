import { z } from "zod";
import { defineOperation } from "../../operation";

export const hostsList = defineOperation({
	name: "hosts_list",
	cli: ["hosts", "list"],
	title: "List hosts",
	description:
		"List the hosts (registered machines) the calling user has access to in the active organization. Use this to find a host's id before creating a workspace or scheduling an automation.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		organizationId: z
			.string()
			.uuid()
			.optional()
			.describe(
				"Organization to list hosts in. Omit for the active organization.",
			),
	}),
	async run(input, ctx) {
		return ctx.api.host.list.query({
			organizationId: input.organizationId ?? ctx.organizationId,
		});
	},
});
