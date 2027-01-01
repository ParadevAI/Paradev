import type {
	BackgroundTask,
	Envelope,
	SessionGoal,
	SessionStatus,
} from "@superset/chat/protocol";
import {
	isDeltaEnvelope,
	isDurableEnvelope,
	sessionActivityStatus,
} from "@superset/chat/protocol";
import type {
	HarnessFactoryOptions,
	LiveSession,
	LiveSessionObserver,
} from "@superset/chat-runtime";
import {
	AGENT_IDENTITY_IDS,
	type AgentIdentityId,
} from "@superset/shared/agent-catalog";
import type { AgentLifecycleEventType } from "../events";
import { chatPortTerminalIds, portManager } from "../ports/port-manager";
import { fanOutAgentLifecycle } from "../trpc/router/notifications/fan-out-agent-lifecycle";
import type { SessionAccount } from "../trpc/router/usage/session-account/session-account";
import { nameWorkspaceFromChatTitle } from "../trpc/router/workspace-creation/utils/workspace-naming-job";
import type { HostServiceContext } from "../types";
import { harnessBinary } from "./acpCatalogue";
import { recordChatLaunch } from "./chatLaunchTarget";
import type { ClosedChat } from "./resumeAfterUpdate";

const LIFECYCLE_BY_STATUS: Partial<
	Record<SessionStatus, AgentLifecycleEventType>
> = {
	running: "Start",
	awaiting_input: "PermissionRequest",
	idle: "Stop",
	dead: "Failed",
};

const MAX_PREVIEW_LENGTH = 4000;
const DETAIL_BROADCAST_MS = 2000;

type BoundChat = {
	sessionId: string;
	terminalId: string;
	workspaceId: string;
	agentId: AgentIdentityId;
	agentSessionId?: string;
	lastEvent?: { type: AgentLifecycleEventType; occurredAt: number };
	lastReply?: string;
	title?: string;
	backgroundTasks?: BackgroundTask[];
	queuedPrompts: number;
	pid?: number;
	established?: true;
	recoveryCommandId?: string;
	account?: SessionAccount;
	/** How the last turn ended when it did not complete. */
	endedTurn?: "stopped" | "failed";
};

/** An agent that can pause its goal starts each further turn for it; Claude waits for a prompt. */
function startsNextTurnItself(goal: SessionGoal | undefined): boolean {
	return goal?.status === "active" && goal.actions.includes("pause");
}

function sameTasks(
	next: BackgroundTask[],
	prior: BackgroundTask[] | undefined,
	{ withDetail }: { withDetail: boolean },
): boolean {
	return (
		prior !== undefined &&
		next.length === prior.length &&
		next.every(
			(task, index) =>
				task.id === prior[index]?.id &&
				task.name === prior[index]?.name &&
				task.canStop === prior[index]?.canStop &&
				task.canBackground === prior[index]?.canBackground &&
				task.subagentStatus === prior[index]?.subagentStatus &&
				(!withDetail || task.detail === prior[index]?.detail),
		)
	);
}

export type ChatAgentBridge = LiveSessionObserver & {
	launching(
		sessionId: string,
		agent: "codex" | "claude",
		env: NodeJS.ProcessEnv,
		command: string,
		accountKey?: string,
	): Promise<void>;
	spawned(sessionId: string, pid: number): void;
	accountCaptured(sessionId: string, account: SessionAccount): void;
	/** A chat Paradev closed mid-turn, shown as unseen until someone looks. */
	closedMidTurn(chat: ClosedChat): void;
	closed(sessionId: string): void;
	scopeClosed(scopeId: string): void;
};

export function agentIdForHarness(
	harness: string,
): AgentIdentityId | undefined {
	const binary = harnessBinary(harness);
	return (AGENT_IDENTITY_IDS as readonly string[]).includes(binary)
		? (binary as AgentIdentityId)
		: undefined;
}

export function createChatAgentBridge(
	ctx: HostServiceContext,
	{ detailBroadcastMs = DETAIL_BROADCAST_MS } = {},
): ChatAgentBridge {
	const chats = new Map<string, BoundChat>();
	const pendingBroadcasts = new Map<string, ReturnType<typeof setTimeout>>();
	const sessionByTerminal = new Map<string, string>();

	const current = (sessionId: string): BoundChat | undefined => {
		const chat = chats.get(sessionId);
		return chat && sessionByTerminal.get(chat.terminalId) === sessionId
			? chat
			: undefined;
	};

	const bindingsChanged = (workspaceId: string) => {
		const pending = pendingBroadcasts.get(workspaceId);
		if (pending) clearTimeout(pending);
		pendingBroadcasts.delete(workspaceId);
		ctx.eventBus.broadcastAgentBindingsChanged({
			workspaceId,
			occurredAt: Date.now(),
		});
	};

	const bindingsChangedSoon = (workspaceId: string) => {
		if (pendingBroadcasts.has(workspaceId)) return;
		const timer = setTimeout(
			() => bindingsChanged(workspaceId),
			detailBroadcastMs,
		);
		timer.unref?.();
		pendingBroadcasts.set(workspaceId, timer);
	};

	const store = (
		chat: BoundChat,
		eventType: AgentLifecycleEventType,
		occurredAt: number,
	) => {
		chat.lastEvent = { type: eventType, occurredAt };
		ctx.terminalAgentStore.recordChatEvent({
			terminalId: chat.terminalId,
			workspaceId: chat.workspaceId,
			eventType,
			agentId: chat.agentId,
			agentSessionId: chat.agentSessionId,
			chatSessionId: chat.sessionId,
			...(chat.account ? { account: chat.account } : {}),
			occurredAt,
		});
	};

	const attach = (chat: BoundChat) => {
		store(
			chat,
			chat.lastEvent?.type ?? "Attached",
			chat.lastEvent?.occurredAt ?? Date.now(),
		);
		bindingsChanged(chat.workspaceId);
	};

	const bind = (chat: BoundChat, resumedSessionId?: string) => {
		const prior = ctx.terminalAgentStore.lastChatActivity(
			chat.terminalId,
			resumedSessionId,
		);
		if (
			prior &&
			prior.workspaceId === chat.workspaceId &&
			prior.agentId === chat.agentId &&
			(prior.chatSessionId === chat.sessionId ||
				(chat.agentSessionId !== undefined &&
					prior.agentSessionId === chat.agentSessionId)) &&
			(prior.lastEventType === "Stop" || prior.lastEventType === "Failed")
		) {
			chat.lastEvent = {
				type: prior.lastEventType,
				occurredAt: prior.lastEventAt,
			};
		}
		sessionByTerminal.set(chat.terminalId, chat.sessionId);
		chatPortTerminalIds.add(chat.terminalId);
		portManager.upsertSession(
			chat.terminalId,
			chat.workspaceId,
			chat.pid ?? null,
		);
		attach(chat);
	};

	const record = (
		chat: BoundChat,
		eventType: AgentLifecycleEventType,
		occurredAt: number,
	) => {
		store(chat, eventType, occurredAt);
		const preview = eventType === "Stop" ? chat.lastReply : undefined;
		fanOutAgentLifecycle(ctx, {
			workspaceId: chat.workspaceId,
			eventType,
			terminalId: chat.terminalId,
			agent: {
				agentId: chat.agentId,
				...(chat.agentSessionId ? { sessionId: chat.agentSessionId } : {}),
			},
			...(preview ? { preview } : {}),
			occurredAt,
		});
		if (eventType === "Start") chat.lastReply = undefined;
	};

	/** A stop the user made needs no review mark and no notification. */
	const recordQuietStop = (chat: BoundChat) => {
		store(chat, "Stop", chat.lastEvent?.occurredAt ?? Date.now());
		bindingsChanged(chat.workspaceId);
	};

	const onStatus = (
		chat: BoundChat,
		status: SessionStatus,
		goal: SessionGoal | undefined,
		occurredAt: number,
	) => {
		if (status !== "starting" && status !== "dead") chat.established = true;
		const settled = LIFECYCLE_BY_STATUS[status];
		const eventType =
			settled === "Stop" && chat.endedTurn === "failed" ? "Failed" : settled;
		if (!eventType || eventType === chat.lastEvent?.type) return;
		const settledWithoutTurn =
			(eventType === "Stop" || eventType === "Failed") &&
			status !== "dead" &&
			chat.lastEvent?.type !== "Start" &&
			chat.lastEvent?.type !== "PermissionRequest";
		if (settledWithoutTurn) return;
		if (eventType === "Stop" && chat.endedTurn === "stopped") {
			recordQuietStop(chat);
			return;
		}
		if (eventType === "Stop" && startsNextTurnItself(goal)) return;
		record(chat, eventType, occurredAt);
	};

	return {
		started(options: HarnessFactoryOptions) {
			const agentId = agentIdForHarness(options.harness);
			if (!options.terminalId || !agentId) return;
			const chat: BoundChat = {
				sessionId: options.sessionId,
				terminalId: options.terminalId,
				workspaceId: options.scopeId,
				agentId,
				queuedPrompts: 0,
				recoveryCommandId: options.recoveryCommandId,
				...(options.resume
					? { agentSessionId: options.resume.harnessSessionId }
					: {}),
			};
			chats.set(options.sessionId, chat);
			if (!chat.recoveryCommandId)
				bind(chat, options.resume?.quiet ? chat.sessionId : undefined);
		},

		async launching(sessionId, agent, env, command, accountKey) {
			const session = ctx.runtime.chat?.().live.get(sessionId);
			if (session)
				await recordChatLaunch(
					session,
					agent,
					env,
					command,
					ctx.organizationId,
					accountKey,
				);
		},
		spawned(sessionId, pid) {
			const spawnedChat = chats.get(sessionId);
			if (spawnedChat) spawnedChat.pid = pid;
			const chat = current(sessionId);
			if (!chat) return;
			portManager.upsertSession(chat.terminalId, chat.workspaceId, pid);
		},

		accountCaptured(sessionId, account) {
			const chat = chats.get(sessionId);
			if (!chat) return;
			chat.account = account;
			if (current(sessionId)) attach(chat);
		},

		published(envelope: Envelope, session: LiveSession) {
			const chat = chats.get(envelope.sessionId);
			if (!chat) return;
			if (chat.recoveryCommandId) {
				if (
					!isDurableEnvelope(envelope) ||
					envelope.event.type !== "item" ||
					envelope.event.item.kind !== "user_message" ||
					envelope.event.item.clientId !== chat.recoveryCommandId
				)
					return;
				chat.recoveryCommandId = undefined;
				chat.established = true;
				chat.agentSessionId =
					session.state.harnessSessionId ?? chat.agentSessionId;
				bind(chat);
			}
			if (sessionByTerminal.get(chat.terminalId) !== chat.sessionId) return;
			if (session.queuedCount !== chat.queuedPrompts) {
				chat.queuedPrompts = session.queuedCount;
				ctx.terminalAgentStore.updateChat(chat.terminalId, {
					queuedPrompts: chat.queuedPrompts,
				});
				bindingsChanged(chat.workspaceId);
			}
			if (isDeltaEnvelope(envelope)) {
				const { delta } = envelope;
				if (delta.type === "background") {
					const tasks = chat.backgroundTasks?.map((task) =>
						task.id === delta.itemId ? { ...task, detail: delta.append } : task,
					);
					if (!tasks) return;
					chat.backgroundTasks = tasks;
					ctx.terminalAgentStore.updateChat(chat.terminalId, {
						backgroundTasks: tasks,
					});
					bindingsChangedSoon(chat.workspaceId);
					return;
				}
				if (envelope.delta.type !== "tool_input") {
					portManager.checkOutputForHint(
						chat.terminalId,
						envelope.delta.append,
					);
				}
				return;
			}
			if (!isDurableEnvelope(envelope)) return;
			const event = envelope.event;
			if (event.type === "turn") {
				const { status, error } = event.turn;
				chat.endedTurn =
					status === "failed"
						? "failed"
						: status === "interrupted" && error?.kind !== "host_stopped"
							? "stopped"
							: undefined;
				return;
			}
			if (event.type === "item") {
				const { kind, text, parentItemId } = event.item;
				if (
					kind === "agent_message" &&
					typeof text === "string" &&
					!parentItemId
				) {
					chat.lastReply = text.slice(0, MAX_PREVIEW_LENGTH);
				}
				return;
			}
			if (event.type !== "session") return;
			const tasks = event.session.backgroundTasks;
			if (
				tasks &&
				!sameTasks(tasks, chat.backgroundTasks, { withDetail: true })
			) {
				const listChanged = !sameTasks(tasks, chat.backgroundTasks, {
					withDetail: false,
				});
				chat.backgroundTasks = tasks;
				ctx.terminalAgentStore.updateChat(chat.terminalId, {
					backgroundTasks: tasks,
				});
				if (listChanged) bindingsChanged(chat.workspaceId);
				else bindingsChangedSoon(chat.workspaceId);
			}
			const title = event.session.title;
			if (title && title !== chat.title) {
				chat.title = title;
				nameWorkspaceFromChatTitle(
					ctx,
					chat.workspaceId,
					envelope.sessionId,
					title,
				).catch((error) => {
					console.warn("[workspace-title] chat title naming failed", error);
				});
			}
			const harnessSessionId = event.session.harnessSessionId;
			if (harnessSessionId && harnessSessionId !== chat.agentSessionId) {
				chat.agentSessionId = harnessSessionId;
				attach(chat);
			}
			onStatus(
				chat,
				sessionActivityStatus(event.session),
				event.session.goal,
				envelope.ts,
			);
		},

		closedMidTurn(closed) {
			const agentId = agentIdForHarness(closed.harness);
			if (!closed.terminalId || !agentId) return;
			const prior = ctx.terminalAgentStore.lastChatActivity(closed.terminalId);
			if (prior?.chatSessionId === closed.sessionId) return;
			const occurredAt = Date.now();
			ctx.terminalAgentStore.restoreChat({
				terminalId: closed.terminalId,
				workspaceId: closed.scopeId,
				agentId,
				agentSessionId: closed.harnessSessionId,
				chatSessionId: closed.sessionId,
				lastEventType: "Stop",
				startedAt: occurredAt,
				lastEventAt: occurredAt,
			});
			bindingsChanged(closed.scopeId);
		},

		closed(sessionId) {
			const workspaceId = ctx.terminalAgentStore.forgetChats(
				(chat) => chat.chatSessionId === sessionId,
			);
			if (workspaceId) bindingsChanged(workspaceId);
		},
		scopeClosed(scopeId) {
			if (
				ctx.terminalAgentStore.forgetChats(
					(chat) => chat.workspaceId === scopeId,
				)
			)
				bindingsChanged(scopeId);
		},
		stopped(sessionId) {
			const chat = chats.get(sessionId);
			chats.delete(sessionId);
			if (!chat || sessionByTerminal.get(chat.terminalId) !== sessionId) {
				return;
			}
			const previous = chat.established
				? undefined
				: [...chats.entries()]
						.reverse()
						.find(([, other]) => other.terminalId === chat.terminalId);
			if (previous) {
				const [previousId, previousChat] = previous;
				sessionByTerminal.set(chat.terminalId, previousId);
				portManager.upsertSession(
					previousChat.terminalId,
					previousChat.workspaceId,
					previousChat.pid ?? null,
				);
				attach(previousChat);
				ctx.terminalAgentStore.updateChat(previousChat.terminalId, {
					...(previousChat.backgroundTasks
						? { backgroundTasks: previousChat.backgroundTasks }
						: {}),
					queuedPrompts: previousChat.queuedPrompts,
				});
				return;
			}
			sessionByTerminal.delete(chat.terminalId);
			chatPortTerminalIds.delete(chat.terminalId);
			portManager.unregisterSession(chat.terminalId);
			ctx.terminalAgentStore.endChat(chat.terminalId, !!chat.established);
			bindingsChanged(chat.workspaceId);
		},
	};
}
