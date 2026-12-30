import { visibleLine } from "@superset/shared/chat-session-text";
import { z } from "zod";
import { ToolError } from "../../errors";
import { resolveAgentTerminal, waitForAgent } from "../../lib/agent-binding";
import { AGENT_WAIT_TARGETS, agentWaitState } from "../../lib/agent-wait";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { waitTimeoutInput } from "../wait-timeout";
import { agentWorkspaceInput } from "./inputs";

export const agentsWait = defineOperation({
	name: "agents_wait",
	cli: ["agents", "wait"],
	title: "Wait for agent",
	description:
		"Block until an agent reaches a state: settled (finished its turn or needs input), idle, blocked, or working. Pass `terminalId` for an agent in a terminal, or `sessionId` for an agent launched as a chat (the `sessionId` agents_create returned for each). Returns the `state` it reached and the last hook event, and for a `blocked` chat the `pendingRequests` it asks, which sessions_respond answers. Fails when the agent exited or the timeout passes. Use it after agents_create or terminals_send, then read the reply with terminals_read or agents_read (sessions_read for a chat).",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: agentWorkspaceInput,
		terminalId: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Terminal id the agent runs in (the `sessionId` agents_create returned for a terminal). Pass this or sessionId.",
			),
		sessionId: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Chat session id of an agent that runs as a chat (the `sessionId` agents_create returned for a chat). Pass this or terminalId.",
			),
		until: z
			.enum(AGENT_WAIT_TARGETS)
			.default("settled")
			.describe("State to wait for. Default settled."),
		timeoutSeconds: waitTimeoutInput,
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const terminalId = await resolveAgentTerminal(host, {
			workspaceId: input.workspaceId,
			terminalId: input.terminalId,
			chatSessionId: input.sessionId,
		});
		const { observation, timedOut } = await waitForAgent({
			signal: ctx.signal,
			client: host,
			ref: {
				workspaceId: input.workspaceId,
				terminalId,
				chatSessionId: input.sessionId,
			},
			until: input.until,
			timeoutMs: input.timeoutSeconds * 1000,
		});
		const state = agentWaitState(observation);
		const subject = input.sessionId
			? `chat session ${input.sessionId}`
			: `terminal ${terminalId}`;
		if (state === "exited") {
			throw new ToolError(
				`No agent is running in ${subject}`,
				"It exited, or the terminal was closed",
			);
		}
		const { sessionId } = input;
		const pendingRequests =
			sessionId && state === "blocked"
				? await host.sessions.get
						.query({ workspaceId: input.workspaceId, sessionId })
						.then((session) => session.pendingRequests)
						.catch(() => undefined)
				: undefined;
		if (timedOut) {
			const asked = visibleLine(
				(pendingRequests ?? []).map(({ id }) => id).join(", "),
			);
			throw new ToolError(
				`Timed out after ${input.timeoutSeconds}s; agent is ${state}`,
				sessionId
					? asked
						? `It waits for an answer to request ${asked}. Read it with \`paradev sessions read\` and answer with \`paradev sessions respond\``
						: "Wait longer, or check it with sessions read"
					: "Wait longer, or check it with terminals read",
			);
		}
		return {
			...(input.sessionId ? { sessionId: input.sessionId } : {}),
			terminalId,
			state,
			lastEventType: observation.binding?.lastEventType ?? null,
			...(pendingRequests ? { pendingRequests } : {}),
		};
	},
	summary(output) {
		if (!output.sessionId)
			return `Agent in terminal ${output.terminalId} is ${output.state}`;
		const unread =
			output.state === "blocked" && !output.pendingRequests
				? ". This host did not say what it asks: read it with `paradev sessions read`, and update host-service to answer from here"
				: "";
		return `Agent in chat session ${output.sessionId} is ${output.state}${unread}`;
	},
});
