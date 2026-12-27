/** The built-in trigger every Dev has: people's comments on its tasks. Its place in `events` and `list`. */
export const TASK_UPDATES = "tasks";
export const TASK_UPDATES_TITLE = "Task updates";

export interface TriggerApp {
	/** What `add` takes: slack, github, schedule… */
	app: string;
	name: string;
	/** Null for an app that takes no account of its own (a schedule, GitHub). */
	accounts: { id: string; label: string }[] | null;
	events: { events: string[]; config: string[]; needs: string[] }[];
}

export interface TriggerApps {
	apps: TriggerApp[];
	/** The names of the apps nobody connected. */
	notConnected: string[];
}

export interface OwnTrigger {
	id: string;
	title: string;
	instructions: string;
	/** The app's name, with its account when it has one. */
	source: string;
	event: string | null;
	/** The first source's config as `--config` takes it, with names for ids. */
	config: Record<string, string>;
	/** How many more sources it has. */
	more: number;
	today: number;
	paused: boolean;
	/** It sends to the turn's chat, not another one of the Dev's. */
	here: boolean;
	madeBy: string;
}

export interface Page {
	limit?: number;
	offset?: number;
}

export interface TriggerList {
	triggers: OwnTrigger[];
	total: number;
	nextOffset: number | null;
	/** Comments on the Dev's tasks today. */
	taskUpdatesToday: number;
}

export type TriggerOutcome = "working" | "told" | "did" | "skipped" | "failed";

export interface TriggerEvent {
	id: string;
	at: string;
	trigger: string;
	title: string;
	from: string | null;
	outcome: TriggerOutcome;
	note: string | null;
}

export interface TriggerEventDetail extends TriggerEvent {
	triggerId: string;
	link: string | null;
	/** The event's message in the chat. */
	messageId: string | null;
	run: { status: string; startedAt: string | null; endedAt: string | null };
	/** What came in, as text. */
	content: string | null;
}

export interface TriggerEvents {
	events: TriggerEvent[];
	nextOffset: number | null;
}

export type TriggerConfigValue = string | number | boolean | string[];

export interface NewTrigger {
	app: string;
	event?: string;
	account?: string;
	config?: Record<string, TriggerConfigValue>;
	title: string;
	instructions: string;
}

export type TriggerPatch = Partial<
	Pick<NewTrigger, "title" | "instructions" | "config">
>;

export interface EventsQuery extends Page {
	/** A trigger's id, or `tasks`; every trigger when it is left out. */
	id?: string;
	/** 30m, 12h, 7d or an ISO time. */
	since?: string;
}
