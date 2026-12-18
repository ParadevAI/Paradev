import type { ExtensionAPI, ToolDefinition } from "@superset_sh/harness/embed";
import { Type } from "typebox";
import {
	type BackgroundHost,
	seconds,
	type TaskEnd,
	type TaskRecord,
} from "../background/index.ts";
import type { SubagentFolders } from "../subagentTools/index.ts";
import { AGENT_TYPES, type AgentType } from "./agentTypes/index.ts";

export interface SubagentLimits {
	/** Agents one turn may keep working in it at once. */
	concurrent: number;
	/** Agents working in the background at once for a Dev; one more is refused (Claude Code allows 20 in its own machine). */
	background: number;
	/** Model calls one run may make before it's stopped, kept in the turn or in the background. */
	steps: number;
	backgroundSteps: number;
	/** How long one run may take before it's stopped, kept in the turn or in the background. */
	timeMs: number;
	backgroundTimeMs: number;
	/** How long a run kept in the turn is waited for before it moves to the background by itself (Claude Code: 120 s). */
	autoBackgroundMs: number;
	/** Finished agents listed per chat. */
	keep: number;
}

/** A turn may run 30 minutes; agents kept in it must fit with the Dev's own work. */
export const DEFAULT_LIMITS: SubagentLimits = {
	concurrent: 3,
	background: 6,
	steps: 25,
	backgroundSteps: 60,
	timeMs: 8 * 60_000,
	backgroundTimeMs: 25 * 60_000,
	autoBackgroundMs: 2 * 60_000,
	keep: 12,
};

/** A run's budget: a turn that may move work to the background gives its agents the background's. */
export const runBudget = (canBackground: boolean, limits = DEFAULT_LIMITS) =>
	canBackground
		? { steps: limits.backgroundSteps, timeMs: limits.backgroundTimeMs }
		: { steps: limits.steps, timeMs: limits.timeMs };

/** What one agent's result may put in the Dev's context; anything longer is cut. */
const OUTPUT_MAX = 20_000;

const cut = (text: string, max: number) =>
	text.length > max
		? `${text.slice(0, max)}\n… (${text.length - max} more characters cut)`
		: text;

export function rolePrompt(type: AgentType, folders: SubagentFolders) {
	return `You are a ${type.name} helping a Dev (an AI member of a chat in Paradev) with one part of its work. Nobody in the chat sees you: only your final message goes back to the Dev, which decides what to post. The task below is all the context you get, so don't assume anything else was said; the Dev may send you more while you work, or later.
Your scratch folder is ${folders.scratch}: relative paths start there, and it's the only place you may write. You may also read ${folders.read.join(" and ")}.

${type.prompt}`;
}

/** A run's first input is its task; a later one is the Dev's next message to it, with everything before kept. */
export const taskInput = (prompt: string) => `Task: ${prompt}`;

/** A name the Dev can reach an agent by: short, plain, not an id's shape. */
const NAME = /^[a-z][a-z0-9_-]{0,63}$/i;

/** How one run of an agent ended. */
export interface AgentRun {
	id: string;
	name?: string;
	type: string;
	description: string;
	status: "completed" | "failed" | "stopped" | "lost";
	/** Its last message: its result, or what it had so far. */
	output: string;
	error?: string;
	steps: number;
	ms: number;
	/** The Dev's messages it ended before reading. */
	unread?: string[];
}

/** How the Dev names an agent in text. */
export const agentLabel = (agent: Pick<TaskRecord, "id" | "name">) =>
	agent.name ? `${agent.name} (${agent.id})` : agent.id;

const usageLine = (run: AgentRun) => `${run.steps} steps, ${seconds(run.ms)}`;

function unreadText(run: AgentRun): string {
	const unread = run.unread ?? [];
	if (unread.length === 0) return "";
	const one = unread.length === 1;
	return `\n\nIt ended before it read your message${one ? "" : "s"}:\n${unread.map((text) => `- ${text}`).join("\n")}\nSend ${one ? "it" : "them"} again with \`send_message\` to go on.`;
}

/** What the Dev reads of a run: its result, or why there's none, and any message it didn't read. */
export function resultText(run: AgentRun): string {
	if (run.status === "completed")
		return cut(run.output || "(no output)", OUTPUT_MAX) + unreadText(run);
	const why =
		run.status === "stopped"
			? "Stopped"
			: run.status === "lost"
				? `Lost: ${run.error ?? "its run stopped"}`
				: `Failed: ${run.error}`;
	return `${why}${run.output ? `\n\nWhat it had so far:\n${cut(run.output, OUTPUT_MAX)}` : ""}${unreadText(run)}`;
}

/** An agent's background run ended: its notice. */
export function agentEnd(run: AgentRun): TaskEnd {
	const what = `Agent "${run.description}"`;
	const summary =
		run.status === "completed"
			? `${what} finished`
			: run.status === "stopped"
				? `${what} was stopped`
				: run.status === "lost"
					? `${what} didn't finish: ${run.error ?? "its run stopped"}`
					: `${what} failed: ${run.error}`;
	const result =
		run.status === "lost"
			? `What it did is kept: \`send_message\` to ${run.name ?? run.id} picks it up again.`
			: run.status === "stopped" && !run.output
				? undefined
				: resultText(run);
	return {
		status: run.status,
		summary,
		...(result ? { result } : {}),
		usage: usageLine(run),
	};
}

const NOTICE =
	"You'll get a notice when it ends: don't wait for it, check on it or guess what it will find. Tell people in a line what you started, then end the turn or carry on with other work.";
const SESSION_NOTICE =
	"You'll get a notice with its answer when that turn ends: don't wait for it, check on it or guess what it will say. Tell people in a line what you asked, then end the turn or carry on with other work.";

/** A run kept in the turn ended, for the Dev's next step: its result and how to follow up, or why it failed. */
export function inTurnResult(run: AgentRun): string {
	const label = agentLabel(run);
	if (run.status !== "completed")
		return `Agent ${label} (${run.type}) ended without a result. ${run.type} ${label}: ${resultText(run)}`;
	return `${resultText(run)}\n\n(agent ${label}: ${usageLine(run)}; \`send_message\` to it for a follow-up)`;
}

/** A run kept in the turn took too long and moved to the background, for the Dev's next step. */
export const movedToBackground = (
	agent: Pick<TaskRecord, "id" | "name">,
	afterMs: number,
) =>
	`This took over ${seconds(afterMs)}, so agent ${agentLabel(agent)} moved to the background and keeps working. ${NOTICE}`;

/** The next step's input after the turn waited for its agents. */
export function waitedInput(parts: string[]): string {
	return [
		"(Agents you kept in this turn: what came of them. This is the system, not a message from anyone in the chat.)",
		...parts,
	].join("\n\n");
}

/** A background session of the Dev in this chat (a trigger's own session), as the chat's own session sees it. */
export interface BackgroundSession {
	/** Its open session's id. */
	id: string;
	/** Its trigger's title. */
	name: string;
	paused: boolean;
	/** Whether a turn runs in it now. */
	running: boolean;
	lastEndedAt?: string;
	/** Its last ended turn's final text, or why it failed. */
	lastText?: string;
}

/** What `list_agents` shows of a background session's last text. */
const LAST_TEXT_MAX = 500;

const oneLine = (value: string, max: number) => {
	const line = value.replace(/\s+/g, " ").trim();
	return line.length > max
		? `${line.slice(0, max)} … (${line.length - max} more characters cut)`
		: line;
};

/** The ref's background session: its id, or its name in any case. */
export function findSession(
	sessions: BackgroundSession[],
	ref: string,
): BackgroundSession | undefined {
	const key = ref.trim();
	return (
		sessions.find((s) => s.id === key) ??
		sessions.find((s) => s.name.toLowerCase() === key.toLowerCase())
	);
}

function sessionLine(session: BackgroundSession, now: number): string {
	const state = session.paused
		? "paused, takes no message"
		: session.running
			? "a turn runs now"
			: "idle";
	const last = session.lastEndedAt
		? `last turn ended ${seconds(now - Date.parse(session.lastEndedAt))} ago${
				session.lastText
					? `: "${oneLine(session.lastText, LAST_TEXT_MAX)}"`
					: ""
			}`
		: "no turn ended yet";
	return `- ${session.name} (${session.id}) · background session · ${state} · ${last}`;
}

/** What the API does for the agent tools. A thrown error's message is the tool's answer to the model. */
export interface SubagentActions {
	/** Starts an agent's first run; refused past the limits. A retried call returns the agent it started. */
	start(input: {
		toolCallId: string;
		type: string;
		description: string;
		name?: string;
		/** Its first input, `Task: …`. */
		prompt: string;
		background: boolean;
	}): Promise<{ id: string }>;
	/** Tells an agent more: a working one reads it before its next step; an ended one takes it as its next run. */
	message(input: {
		id: string;
		message: string;
		background: boolean;
	}): Promise<"queued" | "started">;
	/** The agent an `agent` call started, and whether this turn waits for it; null when it started none. */
	findStarted?(
		toolCallId: string,
	): Promise<{ id: string; inTurn: boolean } | null>;
	/** The chat's background sessions; only the chat's own session has them. */
	sessions?(): Promise<BackgroundSession[]>;
	/** Gives a background session a message: a turn there reads it before its next step, or it starts a turn. */
	messageSession?(input: {
		id: string;
		message: string;
	}): Promise<"queued" | "started">;
}

export interface SubagentOptions {
	actions: SubagentActions;
	background: BackgroundHost;
	/** Whether the turn may move work to the background: a chat's own turn, not a trigger's or another Dev's question. */
	canBackground: boolean;
	/** An agent kept in the turn: the step ends after this tool round and the turn waits for it. */
	waitFor: (id: string) => void;
	limits?: Partial<SubagentLimits>;
}

const AgentParams = Type.Object({
	description: Type.String({
		description:
			"A few words for what it does (3–5): people and its notice see this",
	}),
	prompt: Type.String({
		description:
			"The task, with all the context it needs: the request, constraints, names, file paths. It sees nothing else",
	}),
	subagent_type: Type.Optional(
		Type.String({
			description: `Its kind: ${AGENT_TYPES.map((a) => `${a.name} (${a.description})`).join("; ")}. Default researcher`,
		}),
	),
	run_in_background: Type.Optional(
		Type.Boolean({
			description:
				"Work in the background (the default): you get its id at once and a notice when it ends, so the chat isn't held. false only when your very next step needs the result",
		}),
	),
	name: Type.Optional(
		Type.String({
			description:
				"A name to reach it by with `send_message` and `task_stop` (letters, digits, - and _)",
		}),
	),
});

const SendParams = Type.Object({
	to: Type.String({
		description: "The agent or background session: its name or id",
	}),
	message: Type.String({
		description:
			"What to tell it: more context, a correction, or (when it has finished) its next task; it keeps everything it did",
	}),
	summary: Type.Optional(
		Type.String({ description: "A few words for what the message is about" }),
	),
});

const NoParams = Type.Object({});

const text = (value: string) => [{ type: "text" as const, text: value }];

/**
 * A Dev's agents, Claude Code's way. `agent` starts a helper with its own fresh context (a researcher, planner, writer
 * or reviewer: its role prompt and the task, never the Dev's prompt, chat or memory; no bash or question tool; it
 * reads only its scratch folder, the Dev's apps and skills, and may run only the `dev` CLI's read commands, so it
 * can't post). In a chat's own turn it works in the background by default: the tool returns its id at once and its
 * end comes as a notice. One kept in the turn ends the step; the turn waits for it and the next step gets its result,
 * and it moves to the background by itself after 2 minutes. `send_message` tells a working one more before its next
 * step, or gives an ended one its next task with everything it did; `list_agents` lists them; `task_stop`
 * (backgroundTools) stops one.
 */
export function createSubagents(opts: SubagentOptions) {
	const limits: SubagentLimits = { ...DEFAULT_LIMITS, ...opts.limits };
	const { actions, background } = opts;
	const may = opts.canBackground;

	const sessions = async () =>
		actions.messageSession ? ((await actions.sessions?.()) ?? []) : [];

	async function find(
		ref: string,
	): Promise<{ agent: TaskRecord } | { session: BackgroundSession }> {
		const key = ref.trim();
		const found = await background.get(key);
		if (found?.kind === "agent") return { agent: found };
		const all = await sessions();
		const session = findSession(all, key);
		if (session) return { session };
		const known = (await background.inChat()).filter((r) => r.kind === "agent");
		const agents = known.length
			? `Agents: ${known.map((r) => r.name ?? r.id).join(", ")}${all.length ? "." : ""}`
			: all.length
				? "There are no agents."
				: "There are none.";
		const others = all.length
			? ` Background sessions: ${all.map((r) => `${r.name} (${r.id})`).join(", ")}`
			: "";
		throw new Error(`No agent ${ref} in this chat. ${agents}${others}`);
	}

	const inTurnText = (label: string, type: string) =>
		`Agent ${label} (${type}) is working in this turn. Its result comes before your next step: don't call anything to wait for it.`;

	const extension = (pi: ExtensionAPI) => {
		const agentTool: ToolDefinition<
			typeof AgentParams,
			{ agentId: string; status: "async_launched" | "in_turn" }
		> = {
			name: "agent",
			label: "Agent",
			description: [
				"Start an agent: a helper with its own fresh context for one part of a long task (research, a plan, a draft, a review).",
				"It sees only your prompt, so put everything it needs in it. Only its final result comes back to you; it can't post in the chat, so you decide what to say.",
				"It works in the background by default: you get its id at once and a notice when it ends, so the chat isn't held. Keep it in the turn (run_in_background: false) only when your very next step needs its result; one that takes over 2 minutes moves to the background anyway.",
				"Start several at once for independent work by calling it several times.",
			].join(" "),
			promptSnippet:
				"Start a helper agent with its own context, in the background",
			parameters: AgentParams,
			executionMode: "sequential",
			async execute(toolCallId, params) {
				const type = AGENT_TYPES.find(
					(a) => a.name === (params.subagent_type ?? "researcher"),
				);
				if (!type)
					throw new Error(
						`Unknown subagent_type "${params.subagent_type}". Types: ${AGENT_TYPES.map((a) => a.name).join(", ")}.`,
					);
				if (!params.prompt.trim()) throw new Error("The agent needs a prompt.");
				const name = params.name?.trim() || undefined;
				if (name && !NAME.test(name))
					throw new Error(
						"A name is letters, digits, - and _, starting with a letter.",
					);
				if (
					name &&
					(await background.inChat()).some(
						(r) => r.name === name && r.status === "running",
					)
				)
					throw new Error(
						`An agent called ${name} is working already; message it with send_message, or pick another name.`,
					);
				const inBackground = (params.run_in_background ?? true) && may;
				const { id } = await actions.start({
					toolCallId,
					type: type.name,
					description: params.description.trim() || type.name,
					...(name ? { name } : {}),
					prompt: taskInput(params.prompt),
					background: inBackground,
				});
				const label = agentLabel({ id, ...(name ? { name } : {}) });
				if (inBackground)
					return {
						content: text(
							`Agent ${label} (${type.name}) is working in the background. ${NOTICE}`,
						),
						details: { agentId: id, status: "async_launched" },
					};
				opts.waitFor(id);
				return {
					content: text(inTurnText(label, type.name)),
					details: { agentId: id, status: "in_turn" },
				};
			},
		};

		const send: ToolDefinition<typeof SendParams, undefined> = {
			name: "send_message",
			label: "Message an agent",
			description:
				"Tell an agent more, by name or id. While it works, it reads your message before its next step. After it ended (or was stopped), it takes your message as its next task with everything it did, in the background, and you get another notice. A background session from `list_agents` takes a message the same way, and you get a notice with its answer.",
			promptSnippet: "Message a working or finished agent",
			parameters: SendParams,
			executionMode: "sequential",
			async execute(_toolCallId, params) {
				const found = await find(params.to);
				if (!params.message.trim()) throw new Error("The message is empty.");
				if ("session" in found) {
					const { session } = found;
					const label = `${session.name} (${session.id})`;
					const how = await actions.messageSession!({
						id: session.id,
						message: params.message,
					});
					return {
						content: text(
							how === "queued"
								? `Message queued for background session ${label}: the turn there reads it before its next step, and you'll get a notice with its answer when that turn ends.`
								: `Background session ${label} took your message in a turn of its own. ${SESSION_NOTICE}`,
						),
						details: undefined,
					};
				}
				const { agent } = found;
				const label = agentLabel(agent);
				const how = await actions.message({
					id: agent.id,
					message: params.message,
					background: may,
				});
				if (how === "queued")
					return {
						content: text(
							`Message queued for ${label}: it reads it before its next step.`,
						),
						details: undefined,
					};
				if (may)
					return {
						content: text(
							`Agent ${label} (${agent.agentType ?? "agent"}) picked it up and is working in the background. ${NOTICE}`,
						),
						details: undefined,
					};
				opts.waitFor(agent.id);
				return {
					content: text(inTurnText(label, agent.agentType ?? "agent")),
					details: undefined,
				};
			},
		};

		const list: ToolDefinition<typeof NoParams, undefined> = {
			name: "list_agents",
			label: "List agents",
			exposure: "deferred",
			description:
				"List this chat's agents: name or id, kind, whether each is working or how it ended, and what it's for. Then the commands and monitors you still run in the background here, with their ids for `task_stop`. In the chat's own session it also lists your background sessions here (each trigger's own session, such as Task updates): whether a turn runs there, and what its last turn ended with.",
			promptSnippet: "List this chat's agents",
			parameters: NoParams,
			async execute() {
				const all = await background.inChat();
				const records = all.filter((r) => r.kind === "agent");
				const jobs = all.filter(
					(r) => r.kind !== "agent" && r.status === "running",
				);
				const shown = [
					...records.filter((r) => r.status === "running"),
					...records
						.filter((r) => r.status !== "running")
						.slice(0, limits.keep),
				];
				const inBackground = await sessions();
				if (!shown.length && !jobs.length && !inBackground.length)
					return {
						content: text("No agents in this chat."),
						details: undefined,
					};
				const now = Date.now();
				const agentLines = shown.map((r) => {
					const state =
						r.status === "running"
							? r.background
								? "working in the background"
								: "working in this turn"
							: r.status;
					return `- ${agentLabel(r)} · ${r.agentType ?? "agent"} · ${state} · started ${seconds(now - Date.parse(r.startedAt))} ago · ${r.description}`;
				});
				const jobLines = jobs.map(
					(r) =>
						`- ${r.id} · ${r.kind === "shell" ? "command" : "monitor"} · running for ${seconds(now - Date.parse(r.startedAt))} · ${r.description}`,
				);
				const lines = [
					...agentLines,
					...jobLines,
					...inBackground.map((session) => sessionLine(session, now)),
				];
				return { content: text(lines.join("\n")), details: undefined };
			},
		};

		pi.registerTool(agentTool);
		pi.registerTool(send);
		pi.registerTool(list);
	};

	return { extension };
}

/**
 * What a step that stopped during `agent` tells the model, so a retry does
 * not start a second agent. An agent kept in the turn is waited for again.
 */
export async function agentStartNote(
	actions: SubagentActions | undefined,
	toolCallId: string,
	waitFor: (id: string) => void,
): Promise<string | undefined> {
	const found = await actions?.findStarted?.(toolCallId);
	if (found === undefined) return undefined;
	if (!found) return "it did not start an agent.";
	if (!found.inTurn)
		return `it started the agent (id ${found.id}). Do not start it again.`;
	waitFor(found.id);
	return `it started the agent (id ${found.id}), which works in this turn: its result comes before your next step. Do not start it again.`;
}

/** The tools' names, for the session's tool list. */
export const SUBAGENT_TOOLS = ["agent", "send_message", "list_agents"];
