import { describe, expect, it } from "bun:test";
import type { AccountOrderEntry } from "renderer/routes/_authenticated/utils/agentAccounts";
import { reorderedAgents } from "./reorderedAgents";

const claudeWork: AccountOrderEntry = { agent: "claude", key: "local:work" };
const claudeHome: AccountOrderEntry = { agent: "claude", key: "local:home" };
const codexWork: AccountOrderEntry = { agent: "codex", key: "local:work" };
const codexHome: AccountOrderEntry = { agent: "codex", key: "local:home" };

describe("reorderedAgents", () => {
	it("names only the agent whose accounts changed places", () => {
		expect(
			reorderedAgents(
				[claudeWork, claudeHome, codexWork, codexHome],
				[claudeHome, claudeWork, codexWork, codexHome],
			),
		).toEqual(["claude"]);
	});

	it("names no agent when an account moved past another agent's accounts", () => {
		expect(
			reorderedAgents(
				[claudeWork, claudeHome, codexWork],
				[claudeWork, codexWork, claudeHome],
			),
		).toEqual([]);
	});
});
