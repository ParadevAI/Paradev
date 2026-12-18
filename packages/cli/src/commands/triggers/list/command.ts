import { boolean, number, string, table } from "@superset/cli-framework";
import { triggersList } from "@superset/tools/operations/triggers/list";
import {
	TRIGGER_LIST_MAX_LIMIT,
	type TriggerListItem,
	type TriggerListPage,
} from "@superset/trpc/chats-trigger-list-schema";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export function renderTriggers(page: TriggerListPage<TriggerListItem>): string {
	const rendered = table(
		page.items.map((trigger) => ({
			title: trigger.title,
			chat: trigger.chat.title,
			dev: trigger.dev.name,
			state: trigger.paused ? "paused" : "active",
			today: trigger.eventsToday,
			id: trigger.id,
		})),
		["title", "chat", "dev", "state", "today", "id"],
		["TITLE", "CHAT", "DEV", "STATE", "TODAY", "ID"],
		[24, 24, 20, 6, 5, 36],
	);
	if (!page.nextCursor) return rendered;
	return `${rendered}\n\nMore triggers available: re-run with --cursor ${page.nextCursor}`;
}

export default command({
	description: "List the triggers of Devs in your chats, newest first",
	options: {
		chat: string().desc("Only triggers in this chat (chat id)"),
		dev: string().desc("Only triggers of this Dev (Dev id)"),
		paused: boolean().desc(
			"Only paused triggers; --no-paused for active ones only",
		),
		limit: number()
			.int()
			.min(1)
			.max(TRIGGER_LIST_MAX_LIMIT)
			.desc(`How many triggers to return, 1-${TRIGGER_LIST_MAX_LIMIT}`),
		cursor: string().desc("Continue from a previous run's nextCursor"),
	},
	run: async ({ ctx, options }) =>
		runOperation(
			triggersList,
			{
				chatId: options.chat,
				devId: options.dev,
				paused: options.paused,
				limit: options.limit,
				cursor: options.cursor,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
	display: (data) => renderTriggers(data as TriggerListPage<TriggerListItem>),
});
