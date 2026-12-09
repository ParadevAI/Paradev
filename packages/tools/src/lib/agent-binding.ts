import type { HostClient as HostServiceClient } from "../context";
import { ToolError } from "../errors";
import {
	type AgentObservation,
	type AgentWaitTarget,
	agentReactedSince,
	agentWaitSatisfied,
	agentWaitState,
	pollUntil,
	withAgentExit,
} from "./agent-wait";
import { INTERRUPT_KEYS } from "./terminal-keys";

const POLL_INTERVAL_MS = 500;
// A prompt that produces no hook event this long after the send was not
// picked up (left in the composer, agent not ready); waiting longer hides it.
const PROMPT_STALL_MS = 10_000;

interface TerminalRef {
	workspaceId: string;
	terminalId: string;
	/** The chat being waited on; another chat bound to the terminal later counts as this one exiting. */
	chatSessionId?: string;
}

export async function waitForAgent({
	client,
	ref,
	until,
	timeoutMs,
	after,
	signal,
}: {
	client: HostServiceClient;
	ref: TerminalRef;
	until: AgentWaitTarget;
	timeoutMs: number;
	after?: number;
	signal?: AbortSignal;
}): Promise<{
	observation: AgentObservation;
	timedOut: boolean;
	stalled?: boolean;
}> {
	const start = Date.now();
	let sawAgent = after !== undefined;
	const read = async () => {
		const observation = await observeAgent(client, ref);
		const tracked = withAgentExit(sawAgent, observation);
		if (observation.binding) sawAgent = true;
		return tracked;
	};
	if (after !== undefined && timeoutMs > PROMPT_STALL_MS) {
		const reaction = await pollUntil({
			read,
			done: (observation) => agentReactedSince(observation, after),
			timeoutMs: PROMPT_STALL_MS,
			intervalMs: POLL_INTERVAL_MS,
			signal,
		});
		if (reaction.timedOut) {
			return { observation: reaction.value, timedOut: false, stalled: true };
		}
	}
	const { value, timedOut } = await pollUntil({
		read,
		done: (observation) =>
			agentWaitSatisfied(observation, until, after) ||
			agentWaitState(observation) === "exited",
		timeoutMs: Math.max(0, timeoutMs - (Date.now() - start)),
		intervalMs: POLL_INTERVAL_MS,
		signal,
	});
	return { observation: value, timedOut };
}

/** A chat's status is kept under a terminal id the host made up for it. */
export async function resolveAgentTerminal(
	client: HostServiceClient,
	ref: { workspaceId: string; terminalId?: string; chatSessionId?: string },
): Promise<string> {
	if (ref.terminalId && ref.chatSessionId) {
		throw new ToolError("Pass --terminal or --session, not both");
	}
	if (ref.terminalId) return ref.terminalId;
	if (!ref.chatSessionId) {
		throw new ToolError(
			"Missing --terminal or --session",
			"Pass the sessionId `agents create` returned: --session for a chat, --terminal for a terminal",
		);
	}
	const bindings = await client.terminalAgents.listByWorkspace.query({
		workspaceId: ref.workspaceId,
	});
	const binding = bindings.find(
		(row) => row.chatSessionId === ref.chatSessionId,
	);
	if (!binding) {
		throw new ToolError(
			`No running agent for chat session ${ref.chatSessionId}`,
			"It was closed, or the host restarted. Read it with `paradev sessions read`",
		);
	}
	return binding.terminalId;
}

export async function observeAgent(
	client: HostServiceClient,
	{ workspaceId, terminalId, chatSessionId }: TerminalRef,
): Promise<AgentObservation> {
	const bindings = await client.terminalAgents.listByWorkspace.query({
		workspaceId,
	});
	const binding = bindings.find((row) => row.terminalId === terminalId);
	if (binding && chatSessionId && binding.chatSessionId !== chatSessionId) {
		return { binding: undefined, terminalAlive: false };
	}
	if (binding) return { binding, terminalAlive: true };
	// An ended binding stays until the next agent's first hook, so it only
	// means "exited" while nothing runs in the shell. Hosts before
	// `terminalAgents.get` can't say; the wait then treats the shell as an
	// agent still starting.
	const ended =
		(await client.terminalAgents.get
			.query({ workspaceId, terminalId })
			.then((row) => row?.endedAt != null)
			.catch(() => false)) &&
		!(await client.terminal.hasRunningProcess
			.query({ workspaceId, terminalId })
			.then((result) => result.running)
			.catch(() => false));
	if (ended) return { binding: undefined, terminalAlive: false };
	const { sessions } = await client.terminal.list.query({ workspaceId });
	return {
		binding: undefined,
		terminalAlive: sessions.some(
			(session) => session.terminalId === terminalId && !session.exited,
		),
	};
}

/**
 * Agents fire no Stop hook when Esc or Ctrl+C interrupts a turn, so the
 * binding would stay "working". The desktop clears it the same way.
 */
export async function clearAgentStatusAfterInterrupt(
	client: HostServiceClient,
	ref: TerminalRef,
	sent: readonly string[],
): Promise<void> {
	if (!sent.some((bytes) => INTERRUPT_KEYS.has(bytes))) return;
	const state = agentWaitState(await observeAgent(client, ref));
	if (state !== "working" && state !== "blocked") return;
	await client.terminalAgents.clearWorkspaceStatuses.mutate(ref);
}
