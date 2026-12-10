import { describe, expect, test } from "bun:test";
import type { HostDb } from "../../../../db";
import { generateNextPromptSuggestion } from "./ai-workspace-names";

const db = {
	select: () => ({
		from: () => ({
			where: () => ({
				get: () => undefined,
				orderBy: () => ({ get: () => undefined }),
			}),
		}),
	}),
} as unknown as HostDb;

describe("generateNextPromptSuggestion", () => {
	test("does not run agents without a read-only mode", async () => {
		for (const agent of [
			"not-an-agent",
			"amp",
			"opencode",
			"vibe",
			"grok",
			"cursor-agent",
		]) {
			await expect(
				generateNextPromptSuggestion(db, {
					agent,
					userMessage: "hello",
					assistantReply: "hi",
					env: {},
				}),
			).resolves.toBeNull();
		}
	});

	test("returns null for empty input or an already aborted request", async () => {
		await expect(
			generateNextPromptSuggestion(db, {
				agent: "claude",
				userMessage: " ",
				assistantReply: "hi",
				env: {},
			}),
		).resolves.toBeNull();
		await expect(
			generateNextPromptSuggestion(
				db,
				{
					agent: "claude",
					userMessage: "hello",
					assistantReply: "hi",
					env: {},
				},
				AbortSignal.abort(),
			),
		).resolves.toBeNull();
	});
});
