import {
	TRIGGER_EVENT_STATUSES,
	TRIGGER_LIST_DEFAULT_LIMIT,
	TRIGGER_LIST_MAX_LIMIT,
	triggerListDate,
} from "@superset/trpc/chats-trigger-list-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { optionalish } from "../pages/inputs";

export const triggerEventsList = defineOperation({
	name: "trigger_events_list",
	cli: ["triggers", "events"],
	title: "List Dev trigger events",
	description:
		"List the events of one Dev trigger, or of every trigger in one chat, newest first. Pass `triggerId` (from triggers_list) or `chatId`. Each event has its status (`pending` waits for the Dev, `handled` was given to it, `dropped` came while the trigger was paused, `capped` came after the Dev's daily cap), what the Dev did with it, the task it is about, who caused it, and the batch that took it with that batch's outcome. Events are kept for good, so results are paginated: when `nextCursor` comes back non-null pass it as `cursor` to get the next batch. A new event never moves or repeats an event across pages.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z
		.object({
			triggerId: optionalish(z.string().uuid()).describe(
				"The trigger whose events to list.",
			),
			chatId: optionalish(z.string().uuid()).describe(
				"List the events of every trigger in this chat.",
			),
			status: optionalish(z.enum(TRIGGER_EVENT_STATUSES)).describe(
				"Only events with this status.",
			),
			since: optionalish(triggerListDate).describe(
				"Only events that came at or after this time (YYYY-MM-DD, as UTC midnight, or ISO 8601).",
			),
			limit: optionalish(
				z.number().int().min(1).max(TRIGGER_LIST_MAX_LIMIT),
			).describe(
				`How many events to return, 1-${TRIGGER_LIST_MAX_LIMIT} (default ${TRIGGER_LIST_DEFAULT_LIMIT}).`,
			),
			cursor: optionalish(z.string().max(256)).describe(
				"The `nextCursor` string from a previous call, passed back unchanged, to fetch the next batch. Omit for the first batch. Treat it as opaque.",
			),
		})
		.refine((input) => input.triggerId || input.chatId, {
			message: "Pass triggerId or chatId",
		}),
	async run(input, ctx) {
		return ctx.api.chats.triggerEventsList.query({
			organizationId: ctx.organizationId,
			...(input.triggerId ? { triggerId: input.triggerId } : {}),
			...(input.chatId ? { groupId: input.chatId } : {}),
			...(input.status ? { status: input.status } : {}),
			...(input.since ? { since: input.since } : {}),
			...(input.limit ? { limit: input.limit } : {}),
			...(input.cursor ? { cursor: input.cursor } : {}),
		});
	},
});
