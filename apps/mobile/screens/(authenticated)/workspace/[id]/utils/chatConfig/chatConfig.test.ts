import { describe, expect, it } from "bun:test";
import type { SessionConfigOption } from "@superset/chat/protocol";
import { DEFAULT_ALIAS_MODEL_ID } from "@superset/shared/agent-models";
import {
	chatConfigChipLabel,
	splitChatConfig,
	withPendingConfig,
} from "./chatConfig";

const model: SessionConfigOption = {
	id: "model",
	label: "Model",
	category: "model",
	currentValue: "opus",
	options: [
		{ id: DEFAULT_ALIAS_MODEL_ID, label: "Default", description: "Sonnet 4.5" },
		{ id: "opus", label: "Opus" },
	],
};
const effort: SessionConfigOption = {
	id: "effort",
	label: "Effort",
	category: "thought_level",
	currentValue: "high",
	options: [
		{ id: "low", label: "Low" },
		{ id: "high", label: "High" },
	],
};
const fast: SessionConfigOption = {
	id: "fast",
	label: "Fast mode",
	currentValue: "on",
	options: [
		{ id: "on", label: "On" },
		{ id: "off", label: "Off" },
	],
};
const mode: SessionConfigOption = {
	id: "mode",
	label: "Mode",
	category: "mode",
	currentValue: "default",
	options: [{ id: "default", label: "Default" }],
};
const sandbox: SessionConfigOption = {
	id: "sandbox",
	label: "Sandbox",
	currentValue: "strict",
	options: [{ id: "strict", label: "Strict" }],
};

describe("splitChatConfig", () => {
	it("gives model, effort and Fast their own places and keeps the rest as rows", () => {
		expect(splitChatConfig([mode, model, sandbox, effort, fast])).toEqual({
			model,
			effort,
			fast,
			others: [sandbox],
		});
	});

	it("treats an option named fast as a row when it is not an on/off toggle", () => {
		const fastChoice = { ...fast, options: [{ id: "x", label: "X" }] };
		expect(splitChatConfig([fastChoice]).others).toEqual([fastChoice]);
	});
});

describe("chatConfigChipLabel", () => {
	it("names the model, the effort and Fast when it is on", () => {
		expect(
			chatConfigChipLabel(splitChatConfig([model, effort, fast]), "Fast"),
		).toBe("Opus · High · Fast");
	});

	it("names what the default model resolves to", () => {
		const onDefault = { ...model, currentValue: DEFAULT_ALIAS_MODEL_ID };
		expect(chatConfigChipLabel(splitChatConfig([onDefault]), "Fast")).toBe(
			"Sonnet 4.5",
		);
	});

	it("has no label for a session without settings", () => {
		expect(
			chatConfigChipLabel(splitChatConfig([mode]), "Fast"),
		).toBeUndefined();
	});
});

describe("withPendingConfig", () => {
	it("shows a pick until the session reports a different value", () => {
		const pending = { effort: { value: "low", from: "high" } };
		expect(withPendingConfig([effort], pending)[0]?.currentValue).toBe("low");
		const moved = { ...effort, currentValue: "low" };
		expect(withPendingConfig([moved], pending)[0]).toBe(moved);
	});
});
