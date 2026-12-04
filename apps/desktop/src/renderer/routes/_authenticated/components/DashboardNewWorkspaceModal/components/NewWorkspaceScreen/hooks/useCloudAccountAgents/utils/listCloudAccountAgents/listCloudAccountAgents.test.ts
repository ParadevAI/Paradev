import { describe, expect, test } from "bun:test";
import { listCloudAccountAgents } from "./listCloudAccountAgents";

describe("listCloudAccountAgents", () => {
	test("lists the cloud agents that take an account, not Paradev's own", () => {
		const ids = listCloudAccountAgents().map((agent) => agent.id);
		expect(ids).toContain("claude");
		expect(ids).toContain("codex");
		expect(ids).not.toContain("pdev");
	});
});
