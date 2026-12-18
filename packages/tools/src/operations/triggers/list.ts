import {
	TRIGGER_LIST_DEFAULT_LIMIT,
	TRIGGER_LIST_MAX_LIMIT,
} from "@superset/trpc/chats-trigger-list-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { optionalish } from "../pages/inputs";

export const triggersList = defineOperation({
	name: "triggers_list",
	cli: ["triggers", "list"],
	title: "List Dev triggers",
	description:
		"List the triggers of Devs in the chats the caller is a member of, in the active organization, newest first. A trigger is what a Dev listens to in a chat, such as task updates; each one says whether it is paused, its chat, its Dev, and the Dev's events today (the daily cap counts these). Use this to find a trigger's id before calling trigger_events_list. Results are paginated: when `nextCursor` comes back non-null pass it as `cursor` to get the next batch.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		chatId: optionalish(z.string().uuid()).describe(
			"Only triggers in this chat. Omit for every chat the caller is in.",
		),
		devId: optionalish(z.string().uuid()).describe(
			"Only triggers of this Dev.",
		),
		paused: optionalish(z.boolean()).describe(
			"True for paused triggers only, false for active ones only. Omit for both.",
		),
		limit: optionalish(
			z.number().int().min(1).max(TRIGGER_LIST_MAX_LIMIT),
		).describe(
			`How many triggers to return, 1-${TRIGGER_LIST_MAX_LIMIT} (default ${TRIGGER_LIST_DEFAULT_LIMIT}).`,
		),
		cursor: optionalish(z.string().max(256)).describe(
			"The `nextCursor` string from a previous call, passed back unchanged, to fetch the next batch. Omit for the first batch. Treat it as opaque.",
		),
	}),
	async run(input, ctx) {
		return ctx.api.chats.triggersList.query({
			organizationId: ctx.organizationId,
			...(input.chatId ? { groupId: input.chatId } : {}),
			...(input.devId ? { devId: input.devId } : {}),
			...(input.paused !== undefined ? { paused: input.paused } : {}),
			...(input.limit ? { limit: input.limit } : {}),
			...(input.cursor ? { cursor: input.cursor } : {}),
		});
	},
});
