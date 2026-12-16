import { expect, test } from "bun:test";
import { buildDevDefinition } from "../../definition/index.ts";
import { PLATFORM_PROMPT } from "../platform/index.ts";
import { stepPrompt } from "./stepPrompt.ts";

test("a function turn's prompt ends with the platform text the box runner uses", () => {
	const definition = buildDevDefinition({
		devId: "dev-1",
		chatId: "chat-1",
		dev: { kind: "custom", name: "Juniper", description: "Tracks bills" },
		groupName: null,
		ownerName: "Alice",
		ownerOneToOne: true,
		devAsk: false,
		apps: [],
		skills: [],
		dailyTokens: 1_000,
	});
	const files: Record<string, string> = {
		"/agent/AGENTS.md": "Track the bills.",
		"/agent/rules/chat-1.md": "Amounts in euros.",
	};
	const prompt = stepPrompt(definition, (path) => files[path] ?? null);
	expect(prompt.preamble()).toContain("Track the bills.");
	const sections = prompt.sections();
	expect(sections.join("\n")).toContain("Amounts in euros.");
	expect(sections.at(-1)).toBe(PLATFORM_PROMPT);
	expect(PLATFORM_PROMPT).toStartWith("## How Devs work");
});
