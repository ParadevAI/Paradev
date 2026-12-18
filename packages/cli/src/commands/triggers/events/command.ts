import { number, string, table } from "@superset/cli-framework";
import { triggerEventsList } from "@superset/tools/operations/triggers/events";
import {
	TRIGGER_EVENT_STATUSES,
	TRIGGER_LIST_MAX_LIMIT,
	type TriggerEventListItem,
	type TriggerListPage,
} from "@superset/trpc/chats-trigger-list-schema";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export function renderTriggerEvents(
	page: TriggerListPage<TriggerEventListItem>,
): string {
	const rendered = table(
		page.items.map((event) => ({
			received: event.receivedAt.replace("T", " ").slice(0, 16),
			status: event.status,
			action: event.action,
			title: event.title,
			task: event.task?.slug,
			by: event.by?.name,
			outcome: event.batchOutcome,
			id: event.id,
		})),
		["received", "status", "action", "title", "task", "by", "outcome", "id"],
		["RECEIVED", "STATUS", "ACTION", "TITLE", "TASK", "BY", "OUTCOME", "ID"],
		[16, 8, 7, 30, 12, 16, 30, 36],
	);
	if (!page.nextCursor) return rendered;
	return `${rendered}\n\nMore events available: re-run with --cursor ${page.nextCursor}`;
}

export default command({
	description:
		"List the events of one trigger, or of every trigger in a chat, newest first",
	options: {
		trigger: string().desc("The trigger whose events to list (trigger id)"),
		chat: string().desc("List the events of every trigger in this chat"),
		status: string()
			.enum(...TRIGGER_EVENT_STATUSES)
			.desc("Only events with this status"),
		since: string().desc(
			"Only events that came at or after this time (YYYY-MM-DD or ISO 8601)",
		),
		limit: number()
			.int()
			.min(1)
			.max(TRIGGER_LIST_MAX_LIMIT)
			.desc(`How many events to return, 1-${TRIGGER_LIST_MAX_LIMIT}`),
		cursor: string().desc("Continue from a previous run's nextCursor"),
	},
	run: async ({ ctx, options }) =>
		runOperation(
			triggerEventsList,
			{
				triggerId: options.trigger,
				chatId: options.chat,
				status: options.status,
				since: options.since,
				limit: options.limit,
				cursor: options.cursor,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
	display: (data) =>
		renderTriggerEvents(data as TriggerListPage<TriggerEventListItem>),
});
