import { describe, expect, test } from "bun:test";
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

describe("the owner's notes Paradev stores", () => {
	const files: Record<string, string> = {
		"/agent/AGENTS.md": "Track the bills.",
		"/agent/memory/you.md": "- From the old file.",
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
			"- Prefers mornings.",
		);
		return [prompt.preamble(), ...prompt.sections()].join("\n\n");
	};

	test("load in the owner's 1:1 and in an answer to another Dev, under the rule to share only what was asked", () => {
		const oneToOne = promptIn({ ownerOneToOne: true, devAsk: false });
		expect(oneToOne).toContain(
			"## Your owner's preferences (private: this 1:1 only)\n\nKept by Paradev, not in your folder: change them with update_owner_notes.\n\n- Prefers mornings.",
		);
		const ask = promptIn({ ownerOneToOne: false, devAsk: true });
		expect(ask).toContain(
			"## Your owner's preferences (private: answering another Dev)\n\nKept by Paradev, not in your folder. You change them only in your owner's 1:1.\nAnswer only what was asked, in your own words. Never paste these notes",
		);
		expect(ask).toContain("- Prefers mornings.");
	});

	test("never load in a group chat", () => {
		const group = promptIn({ ownerOneToOne: false, devAsk: false });
		expect(group).not.toContain("Prefers mornings");
		expect(group).not.toContain("## Your owner's preferences");
	});

	test("replace the file: the prompt neither loads nor names memory/you.md", () => {
		for (const where of [
			{ ownerOneToOne: true, devAsk: false },
			{ ownerOneToOne: false, devAsk: true },
			{ ownerOneToOne: false, devAsk: false },
		]) {
			const text = promptIn(where);
			expect(text).not.toContain("From the old file");
			expect(text).not.toContain("you.md");
		}
	});
});
