import { expect, test } from "bun:test";
import { fromConfigOptions } from "./catalog";

const model = (currentValue: string) => ({
	id: "model",
	label: "Model",
	category: "model" as const,
	currentValue,
	options: [
		{ id: "sonnet", label: "Sonnet" },
		{ id: "opus", label: "Opus" },
	],
});

test("the agent's default model is its current one only when that is a listed model", () => {
	expect(fromConfigOptions([model("sonnet")]).defaultModel).toEqual({
		id: "sonnet",
		label: "Sonnet",
	});
	expect(fromConfigOptions([model("default")]).defaultModel).toBeUndefined();
});
