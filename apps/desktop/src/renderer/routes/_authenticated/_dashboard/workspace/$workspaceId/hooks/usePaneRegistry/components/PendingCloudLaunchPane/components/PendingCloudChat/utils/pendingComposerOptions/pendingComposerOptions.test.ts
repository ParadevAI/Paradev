import { describe, expect, test } from "bun:test";
import { pendingComposerOptions } from "./pendingComposerOptions";

const LABELS = { model: "Model", defaultModel: "Default" };

describe("pendingComposerOptions", () => {
	test("shows only the model and mode chosen at create", () => {
		const options = pendingComposerOptions(
			{
				draftId: "draft",
				agentId: "claude",
				chatModelId: "opus",
				chatModeId: "plan",
			},
			LABELS,
		);
		expect(options.configOptions?.[0]?.options).toEqual([
			{ id: "opus", label: "Opus" },
		]);
		expect(options.currentModeId).toBe("plan");
	});
});
