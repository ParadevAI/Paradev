import { z } from "zod";
import { ToolError } from "../../errors";
import { pollUntil } from "../../lib/agent-wait";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { waitTimeoutInput } from "../wait-timeout";
import { terminalIdInput, terminalWorkspaceInput } from "./inputs";

const POLL_INTERVAL_MS = 500;

export const terminalsWait = defineOperation({
	name: "terminals_wait",
	cli: ["terminals", "wait"],
	title: "Wait for terminal output",
	description:
		"Block until a terminal's screen matches a regular expression, e.g. a dev server's `listening on :\\d+`, and return the matched text as `matched`. Fails when the terminal exits without a match or the timeout passes. Use it for plain shells and commands; to wait on an agent's state, use agents_wait.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: terminalWorkspaceInput,
		terminalId: terminalIdInput,
		match: z
			.string()
			.min(1)
			.describe(
				"Regular expression to look for (multiline: ^ and $ match each row), e.g. 'listening on :\\d+'.",
			),
		maxLines: z
			.number()
			.int()
			.optional()
			.describe("Only search this many rows from the bottom."),
		timeoutSeconds: waitTimeoutInput,
	}),
	async run(input, ctx) {
		let pattern: RegExp;
		try {
			pattern = new RegExp(input.match, "m");
		} catch (error) {
			throw new ToolError(
				"match is not a valid regular expression",
				String(error),
			);
		}
		const client = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const ref = {
			terminalId: input.terminalId,
			workspaceId: input.workspaceId,
		};
		const readScreen = () =>
			client.terminal.snapshot.query({ ...ref, maxLines: input.maxLines });
		const { value } = await pollUntil({
			read: async () => {
				const [{ text }, { sessions }] = await Promise.all([
					readScreen(),
					client.terminal.list.query({ workspaceId: input.workspaceId }),
				]);
				return {
					match: pattern.exec(text)?.[0],
					alive: sessions.some(
						(session) => session.terminalId === input.terminalId,
					),
				};
			},
			done: ({ match, alive }) => match !== undefined || !alive,
			timeoutMs: input.timeoutSeconds * 1000,
			intervalMs: POLL_INTERVAL_MS,
			signal: ctx.signal,
		});
		// The exit can be seen after the screen was read, so read it once more
		// for output printed just before the terminal ended.
		const finalScreen = value.alive
			? null
			: await readScreen()
					.then((snapshot) => snapshot.text)
					.catch(() => null);
		const matched =
			value.match ??
			(finalScreen === null ? undefined : pattern.exec(finalScreen)?.[0]);
		if (matched !== undefined) {
			return { terminalId: input.terminalId, matched };
		}
		if (!value.alive) {
			throw new ToolError(
				`Terminal ${input.terminalId} exited without a match for ${input.match}`,
				"Read its last screen with terminals read",
			);
		}
		throw new ToolError(
			`Timed out after ${input.timeoutSeconds}s without a match for ${input.match}`,
			"Check the screen with terminals read",
		);
	},
	summary: (output) => output.matched,
});
