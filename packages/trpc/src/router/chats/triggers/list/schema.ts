import { z } from "zod";

export const TRIGGER_LIST_DEFAULT_LIMIT = 50;
export const TRIGGER_LIST_MAX_LIMIT = 200;
export const TRIGGER_EVENT_STATUSES = [
	"pending",
	"handled",
	"dropped",
	"capped",
] as const;

export const triggerListDate = z
	.union([z.iso.date(), z.iso.datetime({ offset: true })])
	.transform((value) =>
		/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value,
	);

const limit = z
	.number()
	.int()
	.min(1)
	.max(TRIGGER_LIST_MAX_LIMIT)
	.default(TRIGGER_LIST_DEFAULT_LIMIT);
const cursor = z.string().max(256).optional();

export const triggersListInputSchema = z.object({
	organizationId: z.string().uuid(),
	groupId: z.string().uuid().optional(),
	devId: z.string().uuid().optional(),
	paused: z.boolean().optional(),
	limit,
	cursor,
});

export const triggerEventsListInputSchema = z
	.object({
		organizationId: z.string().uuid(),
		triggerId: z.string().uuid().optional(),
		groupId: z.string().uuid().optional(),
		status: z.enum(TRIGGER_EVENT_STATUSES).optional(),
		since: triggerListDate.optional(),
		limit,
		cursor,
	})
	.refine((input) => input.triggerId || input.groupId, {
		message: "Pass a trigger id or a chat id",
	});

export interface TriggerListItem {
	id: string;
	kind: string;
	title: string;
	instructions: string;
	paused: boolean;
	chat: { id: string; title: string };
	dev: { id: string; name: string };
	/** The Dev's events today, UTC, as the daily cap counts them. */
	eventsToday: number;
	createdAt: string;
}

export interface TriggerEventListItem {
	id: string;
	triggerId: string;
	title: string;
	subtitle: string | null;
	status: (typeof TRIGGER_EVENT_STATUSES)[number];
	action: "told" | "acted" | "skipped" | null;
	task: { id: string; slug: string; title: string } | null;
	by: { id: string; name: string } | null;
	receivedAt: string;
	batchId: string | null;
	batchOutcome: string | null;
}

export interface TriggerListPage<T> {
	items: T[];
	nextCursor: string | null;
}
