import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export const AUTOMATIONS_TOOL = "automations";

const ACTIONS = [
	"list",
	"options",
	"create",
	"update",
	"pause",
	"resume",
	"delete",
] as const;
type Action = (typeof ACTIONS)[number];

/** One of the Dev's automations. `names`: what the ids in its triggers are called. */
export interface OwnAutomation {
	id: string;
	name: string;
	prompt: string;
	paused: boolean;
	/** It runs in the turn's chat, not another one of the Dev's. */
	here: boolean;
	madeBy: string;
	triggers: Record<string, unknown>[];
	names: Record<string, string>;
}

export interface TriggerChoices {
	source: string;
	lists: {
		field: string;
		total: number;
		options: { id: string; name: string }[];
	}[];
}

export interface AutomationInput {
	name?: string;
	prompt?: string;
	triggers?: unknown[];
}

/** The Dev's own automations. A change posts its card, once per tool call. */
export interface AutomationActions {
	list(): Promise<OwnAutomation[]>;
	options(query: { source: string; search?: string }): Promise<TriggerChoices>;
	create(input: AutomationInput, toolCallId: string): Promise<OwnAutomation>;
	update(
		id: string,
		input: AutomationInput,
		toolCallId: string,
	): Promise<OwnAutomation>;
	pause(id: string, toolCallId: string): Promise<OwnAutomation>;
	resume(id: string, toolCallId: string): Promise<OwnAutomation>;
	delete(id: string, toolCallId: string): Promise<void>;
}

const AutomationsParams = Type.Object({
	action: Type.Union(ACTIONS.map((action) => Type.Literal(action))),
	id: Type.Optional(
		Type.String({
			description: "The automation: for update, pause, resume and delete",
		}),
	),
	name: Type.Optional(
		Type.String({ description: "For create and update: a few words" }),
	),
	prompt: Type.Optional(
		Type.String({
			description:
				"For create and update: what you do at each event or time, written to yourself",
		}),
	),
	triggers: Type.Optional(
		Type.Array(Type.Record(Type.String(), Type.Unknown()), {
			description:
				'For create and update (where it replaces them all: send back the ones to keep, with their id). Each has a kind and its fields; ids come from options, never names. A new message in a Slack channel: {"kind":"slack","event":"message_in_channel","channels":["C0123"]} (optional "messageFilter":"text it contains", "includeThreadReplies":true). A schedule, at most once an hour: {"kind":"schedule","rrule":"FREQ=WEEKLY;BYDAY=MO;BYHOUR=9;BYMINUTE=0","timezone":"Europe/Berlin"}. A pull request: {"kind":"github","event":"pull_request.opened","repositories":["123"]}. Others: sentry {"event":"issue.created","projects":[…]}, linear {"event":"issue.created","teams":[…]}, notion, microsoft_teams, gmail',
		}),
	),
	source: Type.Optional(
		Type.String({
			description:
				"For options: slack, github, linear, sentry, notion, microsoft_teams or gmail",
		}),
	),
	search: Type.Optional(
		Type.String({ description: 'For options: part of a name, e.g. "support"' }),
	),
});

export function automationText(automation: OwnAutomation): string {
	const names = Object.entries(automation.names).map(
		([id, name]) => `${id} is ${name}`,
	);
	return [
		`${automation.id} "${automation.name}" (${[
			automation.paused ? "paused" : "active",
			`made by ${automation.madeBy}`,
			...(automation.here ? [] : ["runs in another chat"]),
		].join(", ")})`,
		`  Triggers: ${JSON.stringify(automation.triggers)}${names.length ? ` (${names.join(", ")})` : ""}`,
		`  Prompt: ${automation.prompt}`,
	].join("\n");
}

export function choicesText({ source, lists }: TriggerChoices): string {
	if (lists.length === 0)
		return `Nothing found in ${source}. Try another word; if there is never anything, ${source} is not connected.`;
	return lists
		.map(({ field, total, options }) =>
			[
				`${field}:`,
				...options.map(({ id, name }) => `- ${name}: ${id}`),
				...(total > options.length
					? [`(${total - options.length} more: search for a name)`]
					: []),
			].join("\n"),
		)
		.join("\n");
}

const DID: Partial<Record<Action, string>> = {
	create: "Created",
	update: "Changed",
	pause: "Paused",
	resume: "Resumed",
};

/** The `automations` tool: the Dev lists and changes what wakes it. Only itself, in its turn's chat. */
export function automationsExtension(actions: AutomationActions) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: AUTOMATIONS_TOOL,
			label: "Automations",
			description:
				"Your own automations: what wakes you in this chat, at a time or when something happens in Slack, GitHub, Linear, Sentry or another connected app. Each event or time starts a turn of yours here with the automation's prompt. Look up ids with options before you create one. You can change them only when a person's message started your turn. Every change shows as your card in the chat, so do not repeat it in your reply.",
			promptSnippet: "List and change your own automations",
			parameters: AutomationsParams,
			executionMode: "sequential",
			async execute(toolCallId, params) {
				const text = await run(actions, params, toolCallId);
				return {
					content: [{ type: "text" as const, text }],
					details: undefined,
				};
			},
		});
	};
}

async function run(
	actions: AutomationActions,
	params: AutomationInput & {
		action: Action;
		id?: string;
		source?: string;
		search?: string;
	},
	toolCallId: string,
): Promise<string> {
	const { action, name, prompt, triggers } = params;
	const input = {
		...(name !== undefined ? { name } : {}),
		...(prompt !== undefined ? { prompt } : {}),
		...(triggers !== undefined ? { triggers } : {}),
	};
	if (action === "list") {
		const all = await actions.list();
		return all.length
			? all.map(automationText).join("\n\n")
			: "You have no automations here.";
	}
	if (action === "options") {
		if (!params.source) throw new Error("Say the source, e.g. slack");
		return choicesText(
			await actions.options({
				source: params.source,
				...(params.search ? { search: params.search } : {}),
			}),
		);
	}
	const changed = (automation: OwnAutomation) =>
		`${DID[action]}. Its card is in the chat.\n${automationText(automation)}`;
	if (action === "create")
		return changed(await actions.create(input, toolCallId));
	const { id } = params;
	if (!id) throw new Error("Say which automation with its id: list them");
	if (action === "delete") {
		await actions.delete(id, toolCallId);
		return "Deleted. Its card is in the chat.";
	}
	return changed(
		action === "update"
			? await actions.update(id, input, toolCallId)
			: await actions[action](id, toolCallId),
	);
}
