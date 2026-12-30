import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type Static, Type } from "typebox";
import {
	appsText,
	type EventsQuery,
	eventsText,
	eventText,
	type NewTrigger,
	type OwnTrigger,
	type Page,
	type TriggerApps,
	type TriggerEventDetail,
	type TriggerEvents,
	type TriggerList,
	type TriggerPatch,
	triggersText,
	triggerText,
} from "../../triggers/index.ts";

export const TRIGGERS_TOOL = "triggers";

const ACTIONS = [
	"apps",
	"list",
	"add",
	"update",
	"pause",
	"resume",
	"remove",
	"events",
	"event",
] as const;

/** The Dev's own triggers. A change posts its card, once per tool call. */
export interface TriggerActions {
	apps(): Promise<TriggerApps>;
	list(page: Page): Promise<TriggerList>;
	add(input: NewTrigger, toolCallId: string): Promise<OwnTrigger>;
	update(
		id: string,
		patch: TriggerPatch,
		toolCallId: string,
	): Promise<OwnTrigger>;
	pause(id: string, toolCallId: string): Promise<OwnTrigger>;
	resume(id: string, toolCallId: string): Promise<OwnTrigger>;
	remove(id: string, toolCallId: string): Promise<void>;
	events(query: EventsQuery): Promise<TriggerEvents>;
	event(id: string): Promise<TriggerEventDetail>;
}

const text = (description: string) =>
	Type.Optional(Type.String({ description }));

const TriggersParams = Type.Object({
	action: Type.Union(ACTIONS.map((action) => Type.Literal(action))),
	id: text(
		"For update, pause, resume and remove: the trigger. For events: only this trigger (tasks: Task updates). For event: the event. The first 8 characters are enough",
	),
	app: text("For add: the app, as apps lists it (slack, github, schedule…)"),
	event: text("For add: the app's event, e.g. message_in_channel"),
	account: text(
		"For add: the account's label or id, needed when the app has more than one",
	),
	config: Type.Optional(
		Type.Record(
			Type.String(),
			Type.Union([
				Type.String(),
				Type.Boolean(),
				Type.Number(),
				Type.Array(Type.String()),
			]),
			{
				description:
					'For add and update (where it replaces the old config): the event\'s fields, with names, e.g. {"channels":"#support"}. A schedule, at most once an hour: {"rrule":"FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0","timezone":"Europe/Berlin"}',
			},
		),
	),
	title: text("For add and update: a few words"),
	instructions: text(
		"For add and update: what you do with each event, written to yourself",
	),
	since: text("For events: 30m, 12h, 7d or an ISO time; 1d when left out"),
	limit: Type.Optional(
		Type.Number({ description: "For list and events: how many, at most 200" }),
	),
	offset: Type.Optional(
		Type.Number({ description: "For list and events: how many to skip" }),
	),
});

/** The `triggers` tool: what sends events to the Dev, and what came in. Only itself, in its turn's chat. */
export function triggersExtension(actions: TriggerActions) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: TRIGGERS_TOOL,
			label: "Triggers",
			description:
				"Your own triggers: each sends you the events of a connected app (Slack, GitHub, Linear, Sentry and others), or a time on a schedule, and each event starts a turn of yours in this chat with the trigger's instructions. apps shows what you can listen to and what each event needs; events shows what came in and what you did. You can change triggers only when a person's message started your turn. Say in your reply what you changed, in a few words: a chat with you alone shows no note of it.",
			promptSnippet: "List and change your own triggers, and see their events",
			parameters: TriggersParams,
			executionMode: "sequential",
			async execute(toolCallId, params) {
				return {
					content: [
						{
							type: "text" as const,
							text: await run(actions, params, toolCallId),
						},
					],
					details: undefined,
				};
			},
		});
	};
}

type Params = Omit<Static<typeof TriggersParams>, "action"> & {
	action: (typeof ACTIONS)[number];
};

const given = <T extends object>(fields: T): T =>
	Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined),
	) as T;

const changed = (did: string, trigger: OwnTrigger) =>
	`${did}. Say so in your reply.\n${triggerText(trigger)}`;

async function run(
	actions: TriggerActions,
	params: Params,
	toolCallId: string,
): Promise<string> {
	const { action, id, app, title, instructions, config } = params;
	const page = given({ limit: params.limit, offset: params.offset });
	switch (action) {
		case "apps":
			return appsText(await actions.apps());
		case "list":
			return triggersText(await actions.list(page));
		case "events":
			return eventsText(
				await actions.events(given({ id, since: params.since, ...page })),
			);
		case "add": {
			if (!app) throw new Error("Say the app: apps lists them");
			if (!title) throw new Error("Give a title: a few words");
			if (!instructions)
				throw new Error("Give instructions: what you do with each event");
			const { event, account } = params;
			return changed(
				"Added",
				await actions.add(
					given({ app, event, account, config, title, instructions }),
					toolCallId,
				),
			);
		}
	}
	if (!id)
		throw new Error(
			action === "event"
				? "Say which event with its id: events lists them"
				: "Say which trigger with its id: list shows them",
		);
	switch (action) {
		case "event":
			return eventText(await actions.event(id));
		case "update":
			return changed(
				"Changed",
				await actions.update(
					id,
					given({ title, instructions, config }),
					toolCallId,
				),
			);
		case "pause":
			return changed("Paused", await actions.pause(id, toolCallId));
		case "resume":
			return changed("Resumed", await actions.resume(id, toolCallId));
		case "remove":
			await actions.remove(id, toolCallId);
			return "Removed. Say so in your reply.";
	}
}
