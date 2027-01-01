import { describe, expect, test } from "bun:test";
import { buildDevDefinition } from "../../definition/index.ts";
import { PLATFORM_PROMPT, THREADS_PROMPT } from "../platform/index.ts";
import { stepPrompt } from "./stepPrompt.ts";

test("a function turn's prompt ends with the platform text, with the threads part before it only where the turn controls them", () => {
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
	expect(sections).not.toContain(THREADS_PROMPT);
	const controlling = stepPrompt(definition, () => null, {
		controlsThreads: true,
	}).sections();
	expect(controlling.slice(-2)).toEqual([THREADS_PROMPT, PLATFORM_PROMPT]);
});

describe("the owner's preferences in memory/you.md", () => {
	const files: Record<string, string> = {
		"/agent/AGENTS.md": "Track the bills.",
		"/agent/memory/you.md": "- Prefers mornings.",
	};
	const promptIn = (where: { ownerOneToOne: boolean; devAsk: boolean }) => {
		const prompt = stepPrompt(
			buildDevDefinition({
				devId: "dev-1",
				chatId: "chat-1",
				dev: { kind: "personal", name: "Juniper", description: "" },
				groupName: where.ownerOneToOne ? null : "Trip",
				ownerName: "Alice",
				apps: [],
				skills: [],
				dailyTokens: 1_000,
				...where,
			}),
			(path) => files[path] ?? null,
		);
		return [prompt.preamble(), ...prompt.sections()].join("\n\n");
	};

	test("load in the owner's 1:1 and in an answer to another Dev, under the rule to share only what was asked", () => {
		const oneToOne = promptIn({ ownerOneToOne: true, devAsk: false });
		expect(oneToOne).toContain(
			"## Your owner's preferences (private: this 1:1 only)\n\nFile: /agent/memory/you.md.\n\n- Prefers mornings.",
		);
		const ask = promptIn({ ownerOneToOne: false, devAsk: true });
		expect(ask).toContain(
			"## Your owner's preferences (private: answering another Dev)\n\nFile: /agent/memory/you.md.\nAnswer only what was asked, in your own words. Never paste this file",
		);
		expect(ask).toContain("- Prefers mornings.");
	});

	test("never load in a group chat", () => {
		const group = promptIn({ ownerOneToOne: false, devAsk: false });
		expect(group).not.toContain("Prefers mornings");
		expect(group).not.toContain("## Your owner's preferences");
	});
});
