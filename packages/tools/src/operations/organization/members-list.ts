import { z } from "zod";
import { defineOperation } from "../../operation";

export const organizationMembersList = defineOperation({
	name: "organization_members_list",
	cli: ["organization", "members", "list"],
	title: "List organization members",
	description:
		"List members of the active organization. Use this to look up a user's id by name or email before assigning a task or filtering by assignee.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		search: z
			.string()
			.min(1)
			.nullish()
			.describe("Free-text search on name or email."),
		limit: z
			.number()
			.int()
			.positive()
			.max(100)
			.default(50)
			.describe("Max members to return. Default 50, max 100."),
	}),
	async run(input, ctx) {
		return { members: await ctx.api.organization.members.list.query(input) };
	},
});
