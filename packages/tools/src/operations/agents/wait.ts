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
		"Block until an agent reaches a state: settled (finished its turn or needs input), idle, blocked, or working. Pass `terminalId` for an agent in a terminal, or `sessionId` for an agent launched as a chat (the `sessionId` agents_create returned for each). Returns the `state` it reached and the last hook event. Fails when the agent exited or the timeout passes. Use it after agents_create or terminals_send, then read the reply with terminals_read or agents_read (sessions_read for a chat).",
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
		if (timedOut) {
			throw new ToolError(
				`Timed out after ${input.timeoutSeconds}s; agent is ${state}`,
				"Wait longer, or check it with terminals read",
			);
		}
		return {
			...(input.sessionId ? { sessionId: input.sessionId } : {}),
			terminalId,
			state,
			lastEventType: observation.binding?.lastEventType ?? null,
		};
	},
	summary: (output) =>
		`Agent in ${output.sessionId ? `chat session ${output.sessionId}` : `terminal ${output.terminalId}`} is ${output.state}`,
});
