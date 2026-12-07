import { z } from "zod";
import { ToolError } from "../../errors";
import {
	clearAgentStatusAfterInterrupt,
	observeAgent,
	waitForAgent,
} from "../../lib/agent-binding";
import {
	AGENT_WAIT_TARGETS,
	type AgentWaitState,
	agentWaitState,
} from "../../lib/agent-wait";
import { INTERRUPT_KEYS, parseTerminalKeys } from "../../lib/terminal-keys";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { waitTimeoutInput } from "../wait-timeout";
import { terminalIdInput, terminalWorkspaceInput } from "./inputs";

interface SendResult {
	terminalId: string;
	submitted?: boolean;
	keys?: number;
	state?: AgentWaitState;
}

export const terminalsSend = defineOperation({
	name: "terminals_send",
	cli: ["terminals", "send"],
	title: "Send to terminal",
	description:
		"Send text or raw key presses to a terminal ALREADY running in a workspace — e.g. a follow-up prompt to a claude/codex agent — instead of spawning a new session. Targets the terminal by id (the `sessionId` agents_create returned for a terminal, its `terminalId` for a chat, or the `terminalId` terminals_create returned). Use agents_create only to START an agent; use this for every message after. Multi-line text is delivered as a single paste, not separate submits. For an agent launched as a chat, the text is sent as a chat message. Pass `keys` instead of `text` for key presses (e.g. `esc` to interrupt an agent). With `wait`, blocks until the agent reacts and reaches `until`, and returns its `state`; it fails when no agent runs in the terminal (use terminals_wait for a plain shell).",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: terminalWorkspaceInput,
		terminalId: terminalIdInput,
		text: z
			.string()
			.optional()
			.describe("Text to write into the terminal. Pass this or `keys`."),
		keys: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Comma-separated key presses instead of text: a single character, esc, enter, tab, shift+tab, arrows, f1-f12, ctrl+<letter>, alt+<key>.",
			),
		submit: z
			.boolean()
			.default(true)
			.describe("With `text`: press Enter after it. Default true."),
		wait: z
			.boolean()
			.default(false)
			.describe(
				"Block until the agent in the terminal reacts and reaches `until`.",
			),
		until: z
			.enum(AGENT_WAIT_TARGETS)
			.default("settled")
			.describe(
				"With `wait`: settled (finished its turn or needs input), idle, blocked, or working. Default settled.",
			),
		timeoutSeconds: waitTimeoutInput.describe(
			"With `wait`: seconds before giving up, 1-750 (default 600).",
		),
	}),
	async run(input, ctx): Promise<SendResult> {
		if ((input.text === undefined) === (input.keys === undefined)) {
			throw new ToolError("Pass exactly one of text or keys");
		}
		const client = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const ref = {
			workspaceId: input.workspaceId,
			terminalId: input.terminalId,
		};

		const before = input.wait
			? (await observeAgent(client, ref)).binding
			: undefined;
		if (input.wait && !before) {
			throw new ToolError(
				`No agent is running in terminal ${input.terminalId}`,
				"Waiting follows an agent's state; for a plain shell, wait for a screen match with terminals wait",
			);
		}

		let sent: SendResult;
		let interrupted = false;
		if (input.keys !== undefined) {
			const keys = parseTerminalKeys(input.keys);
			interrupted = keys.some((bytes) => INTERRUPT_KEYS.has(bytes));
			for (const data of keys) {
				await client.terminal.writeInput.mutate({ ...ref, data });
			}
			await clearAgentStatusAfterInterrupt(client, ref, keys);
			sent = { terminalId: input.terminalId, keys: keys.length };
		} else {
			sent = await client.terminal.send.mutate({
				...ref,
				text: input.text ?? "",
				submit: input.submit,
			});
		}

		if (!before) return sent;
		const { observation, timedOut, stalled } = await waitForAgent({
			signal: ctx.signal,
			client,
			ref,
			until: input.until,
			timeoutMs: input.timeoutSeconds * 1000,
			// The interrupt clears the status without a new hook event, so the
			// state it leaves is the answer.
			after: interrupted ? undefined : before.lastEventAt,
		});
		const state = agentWaitState(observation);
		if (stalled) {
			throw new ToolError(
				`The agent showed no activity within 10s of the send; it is ${state}`,
				"The text may be sitting in its input box: check with terminals read",
			);
		}
		if (state === "exited") {
			throw new ToolError(
				`The agent in terminal ${input.terminalId} is no longer running`,
			);
		}
		if (timedOut) {
			throw new ToolError(
				`Timed out after ${input.timeoutSeconds}s; agent is ${state}`,
				"Wait longer, or check it with terminals read",
			);
		}
		return { ...sent, state };
	},
	summary: (output) =>
		output.state
			? `Sent to terminal ${output.terminalId}; agent is ${output.state}`
			: `Sent to terminal ${output.terminalId}`,
});
