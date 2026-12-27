import { expect, test } from "bun:test";
import { parseCodexModelPage } from "./codex";

test("Codex keeps each model's reported effort levels in order", () => {
	const model = (id: string, levels: string[]) => ({
		id,
		model: id,
		displayName: id,
		supportedReasoningEfforts: levels.map((reasoningEffort) => ({
			reasoningEffort,
		})),
	});
	const { models } = parseCodexModelPage({
		data: [
			model("gpt-6.3-astra", ["xhigh", "ultra", "persistent"]),
			model("gpt-6.2-astra", ["ultra"]),
			model("new-model", ["new-level"]),
		],
	});
	expect(models.map((entry) => entry.efforts)).toEqual([
		[
			{ id: "xhigh", label: "xHigh" },
			{ id: "ultra", label: "Ultra" },
			{ id: "persistent", label: "Persistent" },
		],
		[{ id: "ultra", label: "Ultra" }],
		[{ id: "new-level", label: "new-level" }],
	]);
});

test("older Codex listings without effort metadata still offer the model", () => {
	const { models } = parseCodexModelPage({
		data: [{ id: "astra", model: "gpt-6.3-astra", displayName: "Astra" }],
	});
	expect(models[0]?.id).toBe("gpt-6.3-astra");
	expect(models[0]?.efforts).toBeUndefined();
});
