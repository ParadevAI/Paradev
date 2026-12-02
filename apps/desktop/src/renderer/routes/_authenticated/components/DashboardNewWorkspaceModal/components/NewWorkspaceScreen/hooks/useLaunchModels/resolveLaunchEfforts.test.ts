import { describe, expect, test } from "bun:test";
import { getAgentEfforts } from "@superset/shared/agent-models";
import { launchConfigOptions } from "../../utils/launchConfigOptions";
import { resolveLaunchEfforts } from "./resolveLaunchEfforts";

const ACP_EFFORTS = [
	{ id: "low", label: "Low" },
	{ id: "medium", label: "Medium" },
	{ id: "high", label: "High" },
];

describe("resolveLaunchEfforts", () => {
	test("returns ACP defaultEfforts for OpenCode when Default model is selected on chat", () => {
		const efforts = resolveLaunchEfforts({
			presetId: "opencode",
			selectedModel: null,
			isChatSurface: true,
			discovered: {
				models: [
					{ id: "opencode/gpt-5", label: "GPT-5" },
					{ id: "opencode/sonnet", label: "Sonnet" },
				],
				defaultEfforts: ACP_EFFORTS,
			},
		});

		expect(efforts).toEqual(ACP_EFFORTS);

		const options = launchConfigOptions({
			modelSupport: {
				presetId: "opencode",
				modelFlag: null,
				models: [{ id: "opencode/gpt-5", label: "GPT-5" }],
			},
			selectedModel: null,
			efforts,
			selectedEffort: null,
			defaultEffortLabel: "Medium",
			labels: {
				model: "Model",
				defaultModel: "Default",
				effort: "Effort",
				defaultEffort: "Default",
			},
		});
		expect(
			options.find((o) => o.category === "thought_level")?.options,
		).toEqual([
			{ id: "__agent_default__", label: "Default", description: "Medium" },
			...ACP_EFFORTS,
		]);
	});

	test("returns ACP defaultEfforts for OpenCode non-default models on chat", () => {
		const efforts = resolveLaunchEfforts({
			presetId: "opencode",
			selectedModel: "opencode/sonnet",
			isChatSurface: true,
			discovered: {
				models: [
					{ id: "opencode/gpt-5", label: "GPT-5", efforts: ACP_EFFORTS },
					{ id: "opencode/sonnet", label: "Sonnet" },
				],
				defaultEfforts: ACP_EFFORTS,
			},
		});

		expect(efforts).toEqual(ACP_EFFORTS);
	});

	test("hides effort slider on chat when model metadata marks reasoning=false", () => {
		const efforts = resolveLaunchEfforts({
			presetId: "opencode",
			selectedModel: "opencode/fast-non-reasoning",
			isChatSurface: true,
			discovered: {
				models: [
					{
						id: "opencode/fast-non-reasoning",
						label: "Fast",
						metadata: { provider: "opencode", reasoning: false },
					},
				],
				defaultEfforts: ACP_EFFORTS,
			},
		});

		expect(efforts).toEqual([]);
	});

	test("does not expose ACP defaultEfforts on terminal surface when preset lacks CLI effort support", () => {
		const efforts = resolveLaunchEfforts({
			presetId: "opencode",
			selectedModel: null,
			isChatSurface: false,
			discovered: {
				models: [{ id: "opencode/gpt-5", label: "GPT-5" }],
				defaultEfforts: ACP_EFFORTS,
			},
		});

		expect(efforts).toEqual([]);
	});

	test("returns ACP defaultEfforts for live-discovered Claude models missing from AGENT_MODEL_SUPPORT", () => {
		const efforts = resolveLaunchEfforts({
			presetId: "claude",
			selectedModel: "opusplan",
			isChatSurface: true,
			discovered: {
				models: [{ id: "opusplan", label: "Opus Plan" }],
				defaultEfforts: ACP_EFFORTS,
			},
		});

		expect(efforts).toEqual(ACP_EFFORTS);
	});

	test("preserves curated per-model effort caps for bundled models", () => {
		const efforts = resolveLaunchEfforts({
			presetId: "codex",
			selectedModel: "gpt-6-luna",
			isChatSurface: true,
			discovered: {
				models: [{ id: "gpt-6-luna", label: "GPT-6 Luna" }],
				defaultEfforts: [...ACP_EFFORTS, { id: "xhigh", label: "Extra High" }],
			},
		});

		expect(efforts).toEqual(getAgentEfforts("codex", "gpt-6-luna"));
	});

	test("prefers explicit per-model efforts reported on the catalog entry", () => {
		const perModel = [{ id: "high", label: "High", model: "model-high" }];
		const efforts = resolveLaunchEfforts({
			presetId: "cursor-agent",
			selectedModel: "composer-2",
			isChatSurface: false,
			discovered: {
				models: [{ id: "composer-2", label: "Composer 2", efforts: perModel }],
			},
		});

		expect(efforts).toEqual(perModel);
	});
});
