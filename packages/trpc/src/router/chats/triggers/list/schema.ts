import { z } from "zod";

export const TRIGGER_EVENTS_DEFAULT_LIMIT = 25;
export const TRIGGER_EVENTS_MAX_LIMIT = 100;
export const TRIGGER_EVENT_STATUSES = [
	"pending",
	"handled",
	"dropped",
	"capped",
] as const;

/** `GET /cli/triggers/events`: one trigger of the Dev's, or all of them in the chat. */
export const devTriggerEventsQuery = z.object({
	trigger: z.string().uuid().optional(),
	status: z.enum(TRIGGER_EVENT_STATUSES).optional(),
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(TRIGGER_EVENTS_MAX_LIMIT)
		.default(TRIGGER_EVENTS_DEFAULT_LIMIT),
	cursor: z.string().max(256).optional(),
});

export interface DevTrigger {
	id: string;
	kind: string;
	title: string;
	instructions: string;
	paused: boolean;
	/** The Dev's events today, UTC, as the daily cap counts them. */
	eventsToday: number;
	/** Whether a turn runs in the trigger's session now. */
	running: boolean;
	lastEndedAt?: string;
	/** The last ended turn's final text, or why it failed. */
	lastText?: string;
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
