import { existsSync } from "node:fs";
import { join } from "node:path";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import {
	type AssistantMessage,
	isContextOverflow,
} from "@earendil-works/pi-ai";
import {
	type AgentSession,
	type AgentSessionEvent,
	createAgentSession,
	createToolSearchExtension,
	getLatestCompactionEntry,
	SessionManager,
	SettingsManager,
} from "@earendil-works/pi-coding-agent";
import {
	type ChatActions,
	createChatUi,
	type PostReply,
	type PostSketch,
	type PostUpdate,
	type QuestionApi,
	questionExtension,
	replyExtension,
	sketchExtension,
	updateExtension,
} from "@superset/dev-runtime/chatTools";
import {
	createSessionModel,
	type ModelConfig,
} from "@superset/dev-runtime/model";
import {
	type DevIdentity,
	identityLine,
	memoryPrompt,
	orientationPrompt,
	ownerNotesPrompt,
	PLATFORM_PROMPT,
	PromptLoader,
	turnInput,
} from "@superset/dev-runtime/prompt";
import {
	archiveSession,
	clearHandover,
	compactionReserve,
	DEFAULT_ROLLOVER,
	HANDOVER_REQUEST,
	type Rollover,
	type RolloverLimits,
	type RolloverReason,
	readHandover,
	rolloverReason,
	writeHandover,
} from "@superset/dev-runtime/rollover";
import {
	type BackgroundHost,
	createBackgroundHost,
} from "../background/background.ts";
import {
	BACKGROUND_TOOLS,
	backgroundTools,
} from "../background-tools/background-tools.ts";
import { chatActionsOverHttp } from "../chat-actions/chat-actions.ts";
import type { OpenedSession } from "../hub/hub.ts";
import { lastReplyText } from "../last-reply/last-reply.ts";
import { readAgentFile } from "../memory/memory.ts";
import {
	createSessionMcp,
	pluginsPrompt,
	type TurnPlugin,
} from "../plugins/plugins.ts";
import {
	type ReportEvents,
	reportEventsExtension,
	reportsOverHttp,
} from "../report-events-tool/report-events-tool.ts";
import {
	chatIdOf,
	isPublicSession,
	isTriggerSession,
} from "../session-key/session-key.ts";
import { createSubagents, SUBAGENT_TOOLS } from "../subagents/subagents.ts";
import { noticesOverHttp } from "../turn-http/turn-http.ts";

export interface PiSessionOptions extends ModelConfig {
	/** The Dev's storage: AGENTS.md, mcp.json, sessions/, rules/, memory/. */
	agentDir: string;
	/** The ACP session id: the group id for the chat's own session, `<groupId>.trigger-<id>` for a trigger's in it. */
	sessionId: string;
	/** Who the Dev is (from the wake env); the prompt opens with it and explains its folder for its kind. */
	identity?: DevIdentity | null;
	/** When the chat's session is closed for a fresh one; `DEFAULT_ROLLOVER` unless a test lowers it. */
	rollover?: RolloverLimits;
	/** The question calls behind the chat's extension UI; over HTTP to the API unless a test fakes them. */
	questions?: QuestionApi;
	/** How \`send_update\` posts in the chat; over HTTP to the API unless a test fakes it. */
	updates?: PostUpdate;
	/** How \`reply\` posts the Dev's reply in the chat; over HTTP to the API unless a test fakes it. */
	replies?: PostReply;
	/** How \`sketch\` posts in the chat; over HTTP to the API unless a test fakes it. */
	sketches?: PostSketch;
	/** How a trigger session's \`report_events\` reports; over HTTP to the API unless a test fakes it. */
	eventReports?: ReportEvents;
	/** The box's background work, shared by its chats (main.ts); a session of its own otherwise, noticing over HTTP. */
	background?: BackgroundHost;
	/** How long a turn runs before it's nudged to move the rest to the background; \`LONG_TURN_MS\` unless a test lowers it. */
	longTurnMs?: number;
}

/** A turn that runs this long is told, once, to hand what's left to a background helper (as Claude Code's work moves at 2 min). */
const LONG_TURN_MS = 90_000;
const LONG_TURN_NOTE =
	"(Dev) This turn has run for a while. If more than a few steps remain, hand the rest to an agent (the `agent` tool; it works in the background by default) with everything it needs, reply in a line that you're on it, and end the turn, so the chat isn't held. If you're nearly done, finish.";

const lastAssistant = (session: AgentSession) =>
	session.messages.findLast(
		(m): m is AssistantMessage => m.role === "assistant",
	);
/** Whether a turn has run in this session (a session holds its system prompt before its first turn). */
const hasTurns = (session: AgentSession) =>
	session.messages.some((m) => m.role === "user");
/** The models that answered the latest turn (more than one when `auto` fell back), or null before an answer. */
function answeredBy(session: AgentSession): string | null {
	const start = session.messages.findLastIndex((m) => m.role === "user");
	const ids = new Set(
		session.messages
			.slice(start + 1)
			.flatMap((m) => (m.role === "assistant" ? [m.model] : [])),
	);
	return ids.size > 0 ? [...ids].join(", ") : null;
}

/**
 * Creates or resumes the pi session for one group and keeps it for the box's lifetime: every turn in the chat runs in
 * it, and a box that was stopped resumes it from its JSONL under `<agentDir>/sessions/`. When its context fills, the
 * session is rolled over (see `endTurn`). Discovery of skills, prompt templates and context files is off: the box's
 * instructions are its identity, the platform prompt, the owner's instructions it keeps in `AGENTS.md` (see
 * ownerNotesPrompt), the chat's rules and, in the owner's 1:1 only, the owner's preferences (see memoryPrompt).
 */
export async function openPiSession(
	opts: PiSessionOptions,
): Promise<OpenedSession> {
	const { agentDir, sessionId } = opts;
	// The session's files are keyed by the session; everything that names the chat (questions, rules, updates, the API) by the chat.
	const chatId = chatIdOf(sessionId);
	const trigger = isTriggerSession(sessionId);
	// A visitor's conversation: `reply` answers the visitor, and the owner hears through `dev tell-owner`, so
	// there's no update or question card to land in the owner's chat by mistake.
	const visitor = isPublicSession(sessionId);
	const limits = opts.rollover ?? DEFAULT_ROLLOVER;
	const sessionDir = join(agentDir, "sessions");
	// Env for the current turn (the chat's id), added to every bash command so `dev` works.
	let turnEnv: Record<string, string> = {};
	let ownerOneToOne = false;
	let devAsk = false;
	/** The current session's connected apps, for the prompt. */
	let plugins: () => TurnPlugin[] = () => [];
	/** The roster the current session was given last, so a turn repeats it only when it changed. */
	let roster: string | null = null;
	/** The brief the current session was given last, likewise. */
	let brief: string | null = null;
	const listeners = new Set<(event: AgentSessionEvent) => void>();
	const updateListeners = new Set<(update: SessionUpdate) => void>();
	/** Set while the closing session writes its handover note, which watchers don't need to see streamed. */
	let muted = false;
	/** Aborted when the running turn is cancelled, so a question it's waiting on stops waiting and its subagents stop. */
	let turnAbort = new AbortController();
	/** Whether the running turn may move work to the background: a chat's own turn, as the API says. */
	let canBackground = false;
	let nudge: ReturnType<typeof setTimeout> | undefined;
	const emitUpdate = (update: SessionUpdate) => {
		for (const listener of updateListeners) listener(update);
	};
	const overHttp = chatActionsOverHttp(opts.apiUrl, chatId);
	const chat: ChatActions = {
		reply: opts.replies ?? overHttp.reply,
		sendUpdate: opts.updates ?? overHttp.sendUpdate,
		questions: opts.questions ?? overHttp.questions,
		sketch: opts.sketches ?? overHttp.sketch,
	};
	const ui = createChatUi({
		api: chat.questions,
		turnSignal: () => turnAbort.signal,
		onUpdate: emitUpdate,
	});

	const preamble = () => {
		const identity = opts.identity ?? null;
		return [
			identityLine(identity),
			...(identity ? [orientationPrompt(identity, agentDir)] : []),
			...ownerNotesPrompt({
				agentDir,
				identity,
				ownerOneToOne,
				read: readAgentFile,
			}),
		].join("\n\n");
	};
	const sections = () => [
		...memoryPrompt({
			agentDir,
			groupId: chatId,
			ownerOneToOne,
			devAsk,
			read: readAgentFile,
		}),
		...pluginsPrompt(plugins()),
		PLATFORM_PROMPT,
	];

	// Once per chat, not per session: agents (and background work) outlive the session's rollovers.
	const host =
		opts.background ??
		createBackgroundHost({ agentDir, deliver: noticesOverHttp(opts.apiUrl) });
	const mayBackground = () => canBackground && !trigger && !visitor;
	const commands = backgroundTools({
		agentDir,
		chatId,
		host,
		turnEnv: () => turnEnv,
		turnSignal: () => turnAbort.signal,
		canBackground: mayBackground,
	});
	const subagents = createSubagents({
		agentDir,
		chatId,
		apiUrl: opts.apiUrl,
		model: () => createSessionModel({ ...opts, chatId }),
		turnEnv: () => turnEnv,
		plugins: () => plugins(),
		turnSignal: () => turnAbort.signal,
		canBackground: mayBackground,
		host,
		emit: emitUpdate,
	});

	/** A pi session on `sessionManager`'s history, with its own model runtime and MCP servers. */
	async function build(sessionManager: SessionManager) {
		const model = await createSessionModel({ ...opts, chatId });
		const mcp = createSessionMcp({ agentDir, apiUrl: opts.apiUrl, chatId });
		const settingsManager = SettingsManager.inMemory({
			cacheWarming: "streaming",
			compaction: {
				enabled: true,
				reserveTokens: compactionReserve(model.model.contextWindow, limits),
			},
		});
		const loader = new PromptLoader(
			{
				cwd: agentDir,
				// The Dev's storage; its MCP servers come from `/agent/mcp.json` through createSessionMcp, synced every turn.
				agentDir,
				settingsManager,
				// The only skill is Dev's sketches skill, which the prompt points to by path.
				noSkills: true,
				noPromptTemplates: true,
				noThemes: true,
				noContextFiles: true,
				// The question tool asks through the chat's extension UI (createChatUi), like any extension's select or confirm.
				extensionFactories: [
					...mcp.extensions,
					...(visitor
						? []
						: [questionExtension(ui.askForm), updateExtension(chat)]),
					// A trigger's session never replies: it reports its events, and speaks only when someone is needed.
					...(trigger ? [] : [replyExtension(chat)]),
					sketchExtension(agentDir, chat),
					...(trigger
						? [
								reportEventsExtension(
									opts.eventReports ?? reportsOverHttp(opts.apiUrl, chatId),
								),
							]
						: []),
					subagents.extension,
					// pi's own: loads deferred tools (connected apps' MCP tools, monitor, task_stop, list_agents) by search.
					createToolSearchExtension(),
				],
			},
			{ preamble, sections },
		);
		await loader.reload();
		const { session } = await createAgentSession({
			cwd: agentDir,
			agentDir,
			model: model.model,
			modelRuntime: model.runtime,
			settingsManager,
			resourceLoader: loader,
			sessionManager,
			// `mcp__*` keeps MCP tools declared to the model (mcp.json marks servers `direct`).
			// `mcp__*` keeps MCP tools within reach; their servers' `deferred` exposure (mcp.json) has them load with `tool_search`,
			// as do the deferred built-ins (monitor, task_stop, list_agents).
			tools: [
				"read",
				"write",
				"edit",
				"ls",
				"grep",
				"question",
				"send_update",
				"tool_search",
				...BACKGROUND_TOOLS,
				...SUBAGENT_TOOLS,
				...(trigger ? ["report_events"] : ["reply"]),
				"mcp__*",
			],
			// Our `bash` (each command with this turn's env, long ones in the background), `monitor` and `task_stop`.
			customTools: commands,
		});
		// "rpc": dialogs and notes work (as chat cards), terminal widgets don't.
		await session.bindExtensions({ uiContext: ui, mode: "rpc" });
		session.subscribe((event) => {
			if (!muted) for (const listener of listeners) listener(event);
		});
		plugins = mcp.plugins;
		return {
			session,
			mcp,
			contextWindow: model.model.contextWindow,
			model: model.model.id,
		};
	}

	const existing = SessionManager.findById(agentDir, sessionId, sessionDir);
	let current = await build(
		existing
			? SessionManager.open(existing, sessionDir)
			: SessionManager.create(agentDir, sessionDir, { id: sessionId }),
	);

	/**
	 * Closes the chat's session for a fresh one: the old session writes a handover note (a context overflow can't, so it
	 * falls back to pi's last compaction summary), its JSONL is archived, and the new session's first turn opens with the
	 * note and the chat's recent messages. The note is on disk before the old session leaves, so a box stopped in
	 * between still hands it over; the session is replaced only once the note is settled. Null when the note was
	 * cancelled (a newer message): the old session stays, and the next turn's end tries again.
	 */
	async function rollOver(
		reason: RolloverReason,
		tokens: number | null,
	): Promise<Rollover | null> {
		const old = current;
		let note: string | null = null;
		if (reason !== "overflow") {
			muted = true;
			try {
				await old.session.prompt(HANDOVER_REQUEST);
			} catch {
				// An aborted or failed note: decided below from the last message.
			} finally {
				muted = false;
			}
			const last = lastAssistant(old.session);
			if (last?.stopReason === "aborted") return null;
			if (last?.stopReason !== "error")
				note = lastReplyText(old.session.messages) ?? null;
		}
		note ??=
			getLatestCompactionEntry(old.session.sessionManager.getBranch())
				?.summary ?? null;
		if (note) writeHandover(sessionDir, sessionId, note);
		else clearHandover(sessionDir, sessionId);
		const file = old.session.sessionFile;
		const archived =
			file && existsSync(file) ? archiveSession(sessionDir, file) : "";
		old.session.dispose();
		current = await build(
			SessionManager.create(agentDir, sessionDir, {
				id: sessionId,
				...(archived ? { parentSession: join(sessionDir, archived) } : {}),
			}),
		);
		roster = null;
		brief = null;
		return {
			reason,
			tokens,
			contextWindow: old.contextWindow,
			archived,
			handover: note !== null,
		};
	}

	return {
		get pi() {
			return current.session;
		},
		get model() {
			return answeredBy(current.session) ?? current.model;
		},
		subscribe(listener) {
			listeners.add(listener);
		},
		subscribeUpdates(listener) {
			updateListeners.add(listener);
		},
		cancelTurn() {
			clearTimeout(nudge);
			turnAbort.abort();
		},
		stopJobs() {
			host.stopChat(chatId);
		},
		async startTurn(turn, text) {
			turnAbort = new AbortController();
			canBackground = turn.canBackground === true;
			clearTimeout(nudge);
			if (canBackground && !trigger && !visitor) {
				nudge = setTimeout(() => {
					const live = current.session;
					if (live.isStreaming) void live.steer(LONG_TURN_NOTE).catch(() => {});
				}, opts.longTurnMs ?? LONG_TURN_MS);
			}
			turnEnv = { ...turn.env, DEV_API_URL: opts.apiUrl, DEV_GROUP_ID: chatId };
			ownerOneToOne = turn.ownerOneToOne === true;
			devAsk = turn.devAsk === true;
			const { session, mcp } = current;
			await mcp.startTurn(turn.plugins ?? []);
			// Same tools, but pi re-reads the loader's sections (the chat's rules, the owner's preferences) as it rebuilds.
			session.setActiveToolsByName(session.getActiveToolNames());
			const fresh = !hasTurns(session);
			const input = turnInput(text, turn.chat, {
				fresh,
				handover: fresh ? readHandover(sessionDir, sessionId) : null,
				roster,
				brief,
			});
			if (turn.chat) {
				roster = turn.chat.roster;
				brief = turn.chat.brief ?? null;
			}
			return input;
		},
		async endTurn({ failed }) {
			clearTimeout(nudge);
			const { session, contextWindow } = current;
			// The fresh session's first turn carried the handover note; it's in the session's history now.
			if (hasTurns(session)) clearHandover(sessionDir, sessionId);
			const last = lastAssistant(session);
			const overflow =
				last?.stopReason === "error" && isContextOverflow(last, contextWindow);
			// Any other failure (the model unavailable) would fail the handover note too; the next turn checks again.
			if (failed && !overflow) return null;
			const tokens = session.getContextUsage()?.tokens ?? null;
			const compactions = session.sessionManager
				.getBranch()
				.filter((e) => e.type === "compaction").length;
			const reason = rolloverReason(
				{ tokens, contextWindow, compactions, overflow },
				limits,
			);
			if (!reason) return null;
			const rollover = await rollOver(reason, tokens);
			if (rollover)
				console.log(
					`dev-runner: session ${sessionId} rolled over (${rollover.reason}, ${rollover.tokens ?? "?"} of ${rollover.contextWindow} tokens), archived ${rollover.archived || "nothing"}`,
				);
			return rollover;
		},
	};
}
