import { fromAgentsRun } from "@superset/shared/agent-run-result";
import { isMissingProcedure, RelayDispatchError } from "./relay-client";
import {
	type AgentRunResult,
	describeError,
	type PreviousRunSession,
} from "./run";

/** One host-service, reached through the relay or directly for a sandbox. */
export type HostCaller = {
	mutation<TOutput>(procedure: string, input: object): Promise<TOutput>;
	query<TOutput>(procedure: string, input: object): Promise<TOutput>;
};

type AgentsRunOutput = {
	kind: "terminal";
	sessionId: string;
	label: string;
	/** Set by hosts that opened the launch as a chat. */
	chatSessionId?: string;
};

type SessionsCreateOutput = {
	kind: "chat";
	sessionId: string;
	terminalId: string;
	label: string;
};

type SessionsCapabilitiesOutput = {
	supported: boolean;
	supportsPinnedModel?: boolean;
};

export type LaunchAgentSessionArgs = {
	workspaceId: string;
	agent: string;
	model?: string | null;
	prompt: string;
	/** The caller's gate: may this run open as a chat at all. */
	chat: boolean;
	/** See {@link PreviousRunSession}. Omit when nothing may be continued. */
	previous?: PreviousRunSession;
	/** Show a chat it starts in a background tab of the host's desktop app. */
	openTab?: boolean;
};

/**
 * Starts the agent the way this host supports best: `sessions.create` for an
 * agent the host can chat with, `agents.run` for everything else. A host that
 * predates `sessions` gets the `agents.run` chat request it always got.
 */
export async function launchAgentSession(
	host: HostCaller,
	args: LaunchAgentSessionArgs,
): Promise<AgentRunResult> {
	const result = await startAgentSession(host, args);
	if (args.openTab && result.kind === "chat") {
		// The run has started either way; a host with no desktop, or one too old
		// for chat tabs, only leaves the chat without a tab.
		await host
			.mutation("panes.newTab", {
				workspaceId: args.workspaceId,
				sessionId: result.sessionId,
			})
			.catch((err: unknown) => {
				if (
					isMissingProcedure(err, "panes.newTab") ||
					(err instanceof RelayDispatchError && err.status === 412)
				) {
					return;
				}
				console.warn(
					`[automations] could not open chat ${result.sessionId} in a desktop tab for workspace ${args.workspaceId}:`,
					describeError(err, "panes.newTab"),
				);
			});
	}
	return result;
}

async function startAgentSession(
	host: HostCaller,
	args: LaunchAgentSessionArgs,
): Promise<AgentRunResult> {
	const previous =
		(args.previous?.model ?? null) === (args.model ?? null)
			? args.previous
			: undefined;
	const launch = {
		workspaceId: args.workspaceId,
		agent: args.agent,
		prompt: args.prompt,
	};
	const model = args.model ? { model: args.model } : {};
	// A terminal cannot report a model change made inside the running process.
	const continueTerminalId = args.model
		? undefined
		: previous?.terminalSessionId;
	const agentsRun = (surface: "chat" | undefined) =>
		host
			.mutation<AgentsRunOutput>("agents.run", {
				...launch,
				...model,
				...(continueTerminalId &&
				(surface === "chat" || !previous?.chatSessionId)
					? { continueTerminalId }
					: {}),
				...(surface ? { surface } : {}),
			})
			.then(fromAgentsRun);

	if (!args.chat) return agentsRun(undefined);

	let capabilities: SessionsCapabilitiesOutput;
	try {
		capabilities = await host.query<SessionsCapabilitiesOutput>(
			"sessions.capabilities",
			{ agent: args.agent },
		);
	} catch (err) {
		if (!isMissingProcedure(err, "sessions.capabilities")) throw err;
		return agentsRun("chat");
	}
	if (!capabilities.supported) return agentsRun(undefined);

	const continueSessionId =
		!args.model || capabilities.supportsPinnedModel
			? previous?.chatSessionId
			: undefined;
	// A run recorded before chats had their own kind names only a terminal;
	// `agents.run` is what can still reach the session behind it.
	if (!continueSessionId && continueTerminalId) return agentsRun("chat");

	try {
		const created = await host.mutation<SessionsCreateOutput>(
			"sessions.create",
			{
				...launch,
				...(continueSessionId && args.model
					? { pinnedModel: args.model }
					: model),
				...(continueSessionId ? { continueSessionId } : {}),
			},
		);
		return {
			kind: "chat",
			sessionId: created.sessionId,
			terminalId: created.terminalId,
			label: created.label,
		};
	} catch (err) {
		if (!isMissingProcedure(err, "sessions.create")) throw err;
		return agentsRun("chat");
	}
}
