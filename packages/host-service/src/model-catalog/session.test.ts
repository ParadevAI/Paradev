import { expect, test } from "bun:test";
import { sessionModelCatalog } from "./session";

test("active session options are scoped to their workspace and an empty list is authoritative", () => {
	const session = {
		scopeId: "workspace-a",
		harness: "codex-acp",
		state: {
			harness: "codex-acp",
			status: "idle" as const,
			configOptions: [
				{ id: "model", label: "Model", category: "model", options: [] },
			],
		},
	};
	expect(sessionModelCatalog(session, "workspace-a")).toMatchObject({
		models: [],
		availability: "reported",
	});
	expect(sessionModelCatalog(session, "workspace-b")).toBeUndefined();
	expect(
		sessionModelCatalog(
			{ ...session, state: { ...session.state, status: "dead" } },
			"workspace-a",
		),
	).toBeUndefined();
	expect(
		sessionModelCatalog(
			{ ...session, state: { harness: "codex-acp", status: "idle" } },
			"workspace-a",
		)?.availability,
	).toBe("unknown");
});

test("sessionModelCatalog exposes thought_level options as defaultEfforts and defaultEffort", () => {
	const catalog = sessionModelCatalog(
		{
			scopeId: "workspace-a",
			harness: "opencode-acp",
			state: {
				harness: "opencode-acp",
				status: "idle",
				configOptions: [
					{
						id: "model",
						label: "Model",
						category: "model",
						currentValue: "opencode/gpt-5",
						options: [{ id: "opencode/gpt-5", label: "GPT-5" }],
					},
					{
						id: "thought_level",
						label: "Effort",
						category: "thought_level",
						currentValue: "high",
						options: [
							{ id: "low", label: "Low" },
							{ id: "high", label: "High" },
						],
					},
				],
			},
		},
		"workspace-a",
	);

	expect(catalog?.defaultEffort).toEqual({ id: "high", label: "High" });
	expect(catalog?.defaultEfforts).toEqual([
		{ id: "low", label: "Low" },
		{ id: "high", label: "High" },
	]);
	expect(catalog?.models[0]?.efforts).toEqual(catalog?.defaultEfforts);
});
