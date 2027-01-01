import { expect, test } from "bun:test";
import { BUILTIN_AGENT_LABELS } from "@superset/shared/agent-catalog";
import { BUILT_IN_AGENTS } from "./constants";

test("names only agents that the product has a setup for", () => {
	const labels = new Set(Object.values(BUILTIN_AGENT_LABELS));
	labels.add("Claude Code");

	expect(BUILT_IN_AGENTS.filter((name) => !labels.has(name))).toEqual([]);
});
