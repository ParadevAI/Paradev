import { describe, expect, test } from "bun:test";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { lastReplyText } from "./last-reply.ts";

const assistant = (stopReason: string, text?: string) => ({
	role: "assistant",
	stopReason,
	content: text === undefined ? [] : [{ type: "text", text }],
});
const messages = (...list: unknown[]) => list as AgentSession["messages"];

describe("lastReplyText", () => {
	test("is the final reply's text", () => {
		expect(
			lastReplyText(
				messages(assistant("stop", "first"), assistant("stop", " second ")),
			),
		).toBe("second");
	});

	test("is not an earlier reply when the final message ended without text", () => {
		for (const stopReason of ["length", "error", "toolUse"]) {
			expect(
				lastReplyText(
					messages(
						assistant("stop", "earlier"),
						{ role: "user", content: "again" },
						{
							...assistant(stopReason),
							content: [{ type: "thinking", thinking: "…" }],
						},
					),
				),
			).toBeUndefined();
		}
	});

	test("passes over an aborted message with no content", () => {
		expect(
			lastReplyText(
				messages(assistant("stop", "earlier"), assistant("aborted")),
			),
		).toBe("earlier");
	});
});
