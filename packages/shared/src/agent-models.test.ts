import { describe, expect, it } from "bun:test";
import {
	AGENT_EFFORT_SUPPORT,
	AGENT_MODE_SUPPORT,
	AGENT_MODEL_SUPPORT,
	agentModelOverrides,
	buildAgentEffortArgs,
	buildAgentModeArgs,
	buildAgentModelArgs,
	buildAgentModelEnv,
	getAgentEffortSupport,
	getAgentEfforts,
	getAgentModelListing,
	getAgentModelSupport,
	getAgentModeSupport,
	resolveAgentLaunchPresetId,
	resolveLaunchSelection,
	resolveModel,
	SUPERSET_CHAT_MODELS,
} from "./agent-models";
import { BUILTIN_TERMINAL_AGENT_TYPES } from "./builtin-terminal-agents";

describe("AGENT_MODEL_SUPPORT", () => {
	it("only names defaults the agent offers", () => {
		for (const support of AGENT_MODEL_SUPPORT) {
			if (support.defaultModel === null) continue;
			expect(support.models.map((model) => model.id)).toContain(
				support.defaultModel,
			);
		}
	});

	it("keeps Grok Auto out of catalogs of concrete models", () => {
		const support = getAgentModelSupport("grok");
		expect(support?.defaultModel).toBeNull();
		expect(support?.models.map((model) => model.id)).not.toContain("default");
	});

	it("only references builtin presets (or the superset chat agent)", () => {
		const validIds = new Set<string>([
			...BUILTIN_TERMINAL_AGENT_TYPES,
			"superset",
			"omp",
		]);
		for (const entry of AGENT_MODEL_SUPPORT) {
			expect(validIds.has(entry.presetId)).toBe(true);
		}
	});

	it("has a model flag, a model env, or (superset) neither", () => {
		for (const entry of AGENT_MODEL_SUPPORT) {
			if (entry.presetId === "superset") {
				expect(entry.modelFlag).toBeNull();
			} else if (entry.modelEnv) {
				// env-based presets (Vibe) carry the model via an env var, no flag
				expect(entry.modelFlag).toBeNull();
			} else {
				expect(entry.modelFlag).toBe("--model");
			}
		}
	});

	it("lists at least one model per entry", () => {
		for (const entry of AGENT_MODEL_SUPPORT) {
			expect(entry.models.length).toBeGreaterThan(0);
		}
	});
});

describe("SUPERSET_CHAT_MODELS", () => {
	it("includes opus 5, fable 5.2, fable 5.1, and the current OpenAI models", () => {
		const ids = SUPERSET_CHAT_MODELS.map((model) => model.id);
		expect(ids).toContain("anthropic/claude-opus-5-6");
		expect(ids).toContain("anthropic/claude-opus-5");
		expect(ids).toContain("anthropic/claude-fable-5-2");
		expect(ids).toContain("anthropic/claude-fable-5-1");
		expect(ids).toContain("openai/gpt-6.3-astra");
		expect(ids).toContain("openai/gpt-6.2-astra");
		expect(ids).toContain("openai/gpt-6.2-sol");
		expect(ids).toContain("openai/gpt-6.1-sol");
		expect(ids).toContain("openai/gpt-6-astra");
		expect(ids).toContain("openai/gpt-6-sol");
		expect(ids).toContain("openai/gpt-6-luna");
		expect(ids).toContain("openai/gpt-5.6-sol");
		expect(ids).toContain("openai/gpt-5.6-terra");
		expect(ids).toContain("openai/gpt-5.6-luna");
	});

	it("no longer offers the models Codex retired 2026-08-31", () => {
		const ids = SUPERSET_CHAT_MODELS.map((model) => model.id);
		expect(ids).not.toContain("openai/gpt-5.4");
		expect(ids).not.toContain("openai/gpt-5.3-codex");
	});
});

describe("getAgentModelSupport", () => {
	it("returns the entry for a supported preset", () => {
		expect(getAgentModelSupport("claude")?.modelFlag).toBe("--model");
	});

	it("returns undefined for presets without model support", () => {
		expect(getAgentModelSupport("amp")).toBeUndefined();
		expect(getAgentModelSupport("nonexistent")).toBeUndefined();
	});
});

describe("agentModelOverrides", () => {
	it("drops a stored Grok effort when the agent chooses its model", () => {
		expect(agentModelOverrides("grok", "default", "high")).toEqual({});
		expect(agentModelOverrides("grok", undefined, "high")).toEqual({});
	});

	it("preserves explicit Grok picks and other agents' defaults", () => {
		expect(agentModelOverrides("grok", "grok-5-beta", "medium")).toEqual({
			modelId: "grok-5-beta",
			effortId: "medium",
		});
		expect(agentModelOverrides("claude", "default", "high")).toEqual({
			modelId: "default",
			effortId: "high",
		});
		expect(agentModelOverrides("pi", undefined, "high")).toEqual({
			effortId: "high",
		});
	});
});

describe("buildAgentModelArgs", () => {
	it("omits the model flag for Grok Auto", () => {
		expect(buildAgentModelArgs("grok", "default", "high")).toEqual([]);
	});

	it("launches Grok 5 Beta with a separate effort flag", () => {
		expect(buildAgentModelArgs("grok", "grok-5-beta", "medium")).toEqual([
			"--model",
			"grok-5-beta",
		]);
		expect(getAgentEfforts("grok", "grok-5-beta").map(({ id }) => id)).toEqual([
			"low",
			"medium",
			"high",
		]);
		expect(buildAgentEffortArgs("grok", "medium")).toEqual([
			"--effort",
			"medium",
		]);
	});

	it("builds flag + value tokens", () => {
		expect(buildAgentModelArgs("claude", "sonnet")).toEqual([
			"--model",
			"sonnet",
		]);
	});

	it("returns [] when no model is set", () => {
		expect(buildAgentModelArgs("claude", undefined)).toEqual([]);
		expect(buildAgentModelArgs("claude", "")).toEqual([]);
	});

	it("returns [] for unsupported presets", () => {
		expect(buildAgentModelArgs("amp", "sonnet")).toEqual([]);
	});

	it("sends an id the bundled list lacks as written, and drops a malformed one", () => {
		expect(buildAgentModelArgs("claude", "claude-next")).toEqual([
			"--model",
			"claude-next",
		]);
		expect(buildAgentModelArgs("claude", "bad id")).toEqual([]);
	});

	it("returns [] for superset (model travels via chat metadata)", () => {
		expect(
			buildAgentModelArgs("superset", "anthropic/claude-opus-4-8"),
		).toEqual([]);
	});

	it("includes fable in claude's curated list", () => {
		expect(buildAgentModelArgs("claude", "fable")).toEqual([
			"--model",
			"fable",
		]);
	});

	it("offers pinned claude releases alongside the latest-tracking aliases", () => {
		const ids = getAgentModelSupport("claude")?.models.map((m) => m.id) ?? [];
		// Aliases follow the CLI's newest model; teams standardising on one
		// release need an id that stays put.
		expect(ids).toContain("opus");
		expect(ids).toContain("claude-fable-5-2");
		expect(ids).toContain("claude-fable-5-1");
		expect(ids).toContain("claude-opus-4-8");
		expect(ids).toContain("claude-opus-4-7");
		expect(ids).toContain("claude-opus-5-6");
		expect(ids).toContain("claude-sonnet-4-6");
		expect(ids).toContain("claude-haiku-4-5");
	});

	it("labels claude's aliases and pinned releases as separate sections", () => {
		const models = getAgentModelSupport("claude")?.models ?? [];
		const groupOf = (id: string) =>
			models.find((model) => model.id === id)?.group;
		expect(groupOf("opus")).toBe("Latest");
		expect(groupOf("claude-opus-4-8")).toBe("Pinned releases");
		expect(groupOf("claude-fable-5-2")).toBe("Pinned releases");
		expect(groupOf("claude-fable-5-1")).toBe("Pinned releases");
		// The header carries the distinction, so labels stay bare.
		expect(models.find((model) => model.id === "opus")?.label).toBe("Opus");
	});

	it("passes a pinned legacy claude model through to the CLI flag", () => {
		expect(buildAgentModelArgs("claude", "claude-opus-4-8")).toEqual([
			"--model",
			"claude-opus-4-8",
		]);
	});

	it("includes opus 5 in claude's curated list", () => {
		expect(buildAgentModelArgs("claude", "claude-opus-5")).toEqual([
			"--model",
			"claude-opus-5",
		]);
		expect(buildAgentModelArgs("claude", "claude-opus-5-5")).toEqual([
			"--model",
			"claude-opus-5-5",
		]);
	});

	it("includes fable for the other CLIs that support it", () => {
		expect(buildAgentModelArgs("copilot", "claude-fable-5")).toEqual([
			"--model",
			"claude-fable-5",
		]);
		expect(
			buildAgentModelArgs("cursor-agent", "claude-fable-5-thinking-high"),
		).toEqual(["--model", "claude-fable-5-thinking-high"]);
		expect(
			buildAgentModelArgs(
				"cursor-agent",
				"claude-fable-5-thinking-high",
				"xhigh",
			),
		).toEqual(["--model", "claude-fable-5-thinking-xhigh"]);
		expect(
			buildAgentModelArgs("cursor-agent", "claude-fable-5-1-thinking-high"),
		).toEqual(["--model", "claude-fable-5-1-thinking-high"]);
		expect(buildAgentModelArgs("opencode", "anthropic/claude-fable-5")).toEqual(
			["--model", "anthropic/claude-fable-5"],
		);
	});

	it("includes fable 5.1 as a pinned claude release and for the models.dev harnesses", () => {
		expect(buildAgentModelArgs("claude", "claude-fable-5-1")).toEqual([
			"--model",
			"claude-fable-5-1",
		]);
		for (const preset of ["opencode", "omp"]) {
			expect(buildAgentModelArgs(preset, "anthropic/claude-fable-5-1")).toEqual(
				["--model", "anthropic/claude-fable-5-1"],
			);
		}
	});

	it("offers fable 5.2 in omp, whose catalog already lists it", () => {
		expect(buildAgentModelArgs("omp", "anthropic/claude-fable-5-2")).toEqual([
			"--model",
			"anthropic/claude-fable-5-2",
		]);
	});

	it("includes every GPT-5.6 Codex model", () => {
		for (const model of ["gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"]) {
			expect(buildAgentModelArgs("codex", model)).toEqual(["--model", model]);
		}
	});

	it("offers every GPT-6 Codex model", () => {
		for (const model of [
			"gpt-6.3-astra",
			"gpt-6.2-sol",
			"gpt-6.2-astra",
			"gpt-6.1-sol",
			"gpt-6-astra",
			"gpt-6.1-terra",
			"gpt-6-sol",
			"gpt-6-luna",
		]) {
			expect(buildAgentModelArgs("codex", model)).toEqual(["--model", model]);
		}
	});

	it("includes opus 5 and the current GPT models for the other CLIs", () => {
		for (const model of [
			"claude-opus-5-high",
			"gpt-5.6-terra-medium",
			"gpt-5.6-luna-medium",
		]) {
			expect(buildAgentModelArgs("cursor-agent", model)).toEqual([
				"--model",
				model,
			]);
		}
		for (const model of [
			"anthropic/claude-opus-5",
			"openai/gpt-6-astra",
			"openai/gpt-6-sol",
			"openai/gpt-6-luna",
			"openai/gpt-5.6-sol",
			"openai/gpt-5.6-terra",
			"openai/gpt-5.6-luna",
		]) {
			expect(buildAgentModelArgs("opencode", model)).toEqual([
				"--model",
				model,
			]);
		}
	});

	it("builds OMP model args for configured roles and exact models", () => {
		expect(buildAgentModelArgs("omp", "@plan")).toEqual(["--model", "@plan"]);
		expect(buildAgentModelArgs("omp", "openai-codex/gpt-5.6-sol")).toEqual([
			"--model",
			"openai-codex/gpt-5.6-sol",
		]);
		expect(buildAgentModelArgs("omp", "openai-codex/gpt-6-astra")).toEqual([
			"--model",
			"openai-codex/gpt-6-astra",
		]);
	});
});

describe("AGENT_EFFORT_SUPPORT", () => {
	it("only references builtin presets", () => {
		const validIds = new Set<string>([...BUILTIN_TERMINAL_AGENT_TYPES, "omp"]);
		for (const entry of AGENT_EFFORT_SUPPORT) {
			expect(validIds.has(entry.presetId)).toBe(true);
		}
	});

	it("lists at least one effort per entry", () => {
		for (const entry of AGENT_EFFORT_SUPPORT) {
			expect(entry.efforts.length).toBeGreaterThan(0);
		}
	});

	it("keys model variants by curated models and efforts", () => {
		for (const entry of AGENT_EFFORT_SUPPORT) {
			if (!entry.modelVariants) continue;
			const modelIds = new Set(
				getAgentModelSupport(entry.presetId)?.models.map((m) => m.id),
			);
			const effortIds = new Set(entry.efforts.map((e) => e.id));
			for (const [model, variants] of Object.entries(entry.modelVariants)) {
				expect(modelIds.has(model)).toBe(true);
				for (const effort of Object.keys(variants)) {
					expect(effortIds.has(effort)).toBe(true);
				}
			}
		}
	});
});

describe("AGENT_MODE_SUPPORT", () => {
	it("only references builtin presets", () => {
		const validIds = new Set<string>([...BUILTIN_TERMINAL_AGENT_TYPES, "omp"]);
		for (const entry of AGENT_MODE_SUPPORT) {
			expect(validIds.has(entry.presetId)).toBe(true);
		}
	});

	it("lists at least one mode per entry", () => {
		for (const entry of AGENT_MODE_SUPPORT) {
			expect(entry.modes.length).toBeGreaterThan(0);
		}
	});
});

describe("getAgentModeSupport", () => {
	it("returns OMP plan-mode support", () => {
		expect(getAgentModeSupport("omp")?.modes.map((mode) => mode.id)).toEqual([
			"plan",
		]);
	});

	it("returns undefined for presets without launch modes", () => {
		expect(getAgentModeSupport("claude")).toBeUndefined();
	});
});

describe("resolveAgentLaunchPresetId", () => {
	it("recognizes OMP without reclassifying legacy Pi", () => {
		expect(resolveAgentLaunchPresetId("pi", "omp")).toBe("omp");
		expect(
			resolveAgentLaunchPresetId("custom:omp", "/opt/homebrew/bin/omp"),
		).toBe("omp");
		expect(resolveAgentLaunchPresetId("pi", "C:\\Tools\\OMP.EXE")).toBe("omp");
		expect(resolveAgentLaunchPresetId("pi", "pi")).toBe("pi");
		expect(resolveAgentLaunchPresetId("custom", "")).toBe("custom");
	});

	it("recognizes OMP when the configured command carries arguments", () => {
		expect(resolveAgentLaunchPresetId("pi", "omp --foo")).toBe("omp");
		expect(resolveAgentLaunchPresetId("pi", "/usr/local/bin/omp --foo")).toBe(
			"omp",
		);
		expect(resolveAgentLaunchPresetId("pi", "OMP.EXE --foo")).toBe("omp");
		expect(resolveAgentLaunchPresetId("pi", "pi --foo")).toBe("pi");
	});
});

describe("getAgentEffortSupport", () => {
	it("returns the entry for a supported preset", () => {
		expect(getAgentEffortSupport("claude")?.effortFlag).toBe("--effort");
	});

	it("returns undefined for presets without effort support", () => {
		expect(getAgentEffortSupport("gemini")).toBeUndefined();
		expect(getAgentEffortSupport("superset")).toBeUndefined();
	});
});

describe("buildAgentEffortArgs", () => {
	it("builds flag + value tokens", () => {
		expect(buildAgentEffortArgs("claude", "high")).toEqual([
			"--effort",
			"high",
		]);
	});

	it("prefixes the value for codex config overrides", () => {
		expect(buildAgentEffortArgs("codex", "high")).toEqual([
			"-c",
			"model_reasoning_effort=high",
		]);
	});

	it("returns [] when no effort is set", () => {
		expect(buildAgentEffortArgs("claude", undefined)).toEqual([]);
		expect(buildAgentEffortArgs("claude", "")).toEqual([]);
	});

	it("returns [] for unsupported presets", () => {
		expect(buildAgentEffortArgs("gemini", "high")).toEqual([]);
	});

	it("sends an effort as written and drops a malformed one", () => {
		expect(buildAgentEffortArgs("codex", "persistent")).toEqual([
			"-c",
			"model_reasoning_effort=persistent",
		]);
		expect(buildAgentEffortArgs("claude", "bad id")).toEqual([]);
	});

	it("returns [] for cursor-agent, whose effort rides the model id", () => {
		expect(buildAgentEffortArgs("cursor-agent", "low")).toEqual([]);
	});

	it("returns [] for a reported level that is its own model id", () => {
		expect(
			buildAgentEffortArgs("codex", "high", [
				{ id: "high", label: "High", model: "gpt-x-high" },
			]),
		).toEqual([]);
	});

	it("offers fable 5.2 and gpt-6.2 in opencode, and fable 5.2 in copilot", () => {
		for (const model of [
			"anthropic/claude-fable-5-2",
			"openai/gpt-6.2-astra",
			"openai/gpt-6.2-sol",
		]) {
			expect(buildAgentModelArgs("opencode", model)).toEqual([
				"--model",
				model,
			]);
		}
		expect(buildAgentModelArgs("copilot", "claude-fable-5.2")).toEqual([
			"--model",
			"claude-fable-5.2",
		]);
	});

	it("offers every GPT-6.1 Sol reasoning effort", () => {
		expect(getAgentEfforts("codex", "gpt-6.1-sol").map(({ id }) => id)).toEqual(
			["low", "medium", "high", "xhigh", "max", "ultra"],
		);
	});
});

describe("getAgentEfforts", () => {
	it("offers agy effort only on Gemini models, which alone accept --effort", () => {
		expect(getAgentEfforts("agy", "gemini-4-argon").map((e) => e.id)).toEqual([
			"low",
			"medium",
			"high",
		]);
		expect(getAgentEfforts("agy", "claude-sonnet-4-6")).toEqual([]);
		expect(getAgentEfforts("agy")).toEqual([]);
	});

	it("takes the levels an agent reported for a model over the bundled table", () => {
		const agy = [{ id: "medium", label: "Medium" }];
		expect(getAgentEfforts("agy", "gpt-oss-120b")).toEqual([]);
		expect(getAgentEfforts("agy", "gpt-oss-120b", agy)).toEqual(agy);
		const cursor = [{ id: "high", label: "High", model: "gemini-4-neon-high" }];
		expect(
			buildAgentModelArgs("cursor-agent", "gemini-4-neon-low", "high", cursor),
		).toEqual(["--model", "gemini-4-neon-high"]);
	});

	it("offers Gemini 4 Carbon and Hydrogen in agy, with xhigh only on Hydrogen", () => {
		const agyModels = getAgentModelSupport("agy")?.models.map((m) => m.id);
		expect(agyModels).toContain("gemini-4-carbon");
		expect(agyModels).toContain("gemini-4-neon");
		expect(agyModels).toContain("gemini-4-hydrogen");
		expect(getAgentEfforts("agy", "gemini-4-carbon").map((e) => e.id)).toEqual([
			"low",
			"medium",
			"high",
		]);
		expect(
			getAgentEfforts("agy", "gemini-4-hydrogen").map((e) => e.id),
		).toEqual(["low", "medium", "high", "xhigh"]);
		expect(buildAgentModelArgs("agy", "gemini-4-hydrogen")).toEqual([
			"--model",
			"gemini-4-hydrogen",
		]);
	});

	it("offers codex's top efforts only alongside the models that take them", () => {
		expect(getAgentEfforts("codex", "gpt-5.6-sol").map((e) => e.id)).toEqual([
			"low",
			"medium",
			"high",
			"xhigh",
			"max",
			"ultra",
		]);
		expect(getAgentEfforts("codex", "gpt-6-astra").map((e) => e.id)).toEqual([
			"low",
			"medium",
			"high",
			"xhigh",
			"max",
			"ultra",
		]);
		expect(getAgentEfforts("codex", "gpt-6-sol").map((e) => e.id)).toEqual([
			"low",
			"medium",
			"high",
			"xhigh",
			"max",
			"ultra",
		]);
		expect(getAgentEfforts("codex", "gpt-6-luna").map((e) => e.id)).toEqual([
			"low",
			"medium",
			"high",
			"xhigh",
			"max",
		]);
		expect(getAgentEfforts("codex", "gpt-5.6-luna").map((e) => e.id)).toEqual([
			"low",
			"medium",
			"high",
			"xhigh",
			"max",
		]);
		expect(
			getAgentEfforts("codex", "gpt-6.1-terra").map((e) => e.id),
		).toContain("ultra");
	});

	it("offers an unset or unknown model only the levels every model takes", () => {
		for (const model of [undefined, "gpt-9"]) {
			expect(getAgentEfforts("codex", model).map(({ id }) => id)).toEqual([
				"low",
				"medium",
				"high",
				"xhigh",
				"max",
			]);
		}
	});

	it("returns [] for presets without effort support", () => {
		expect(getAgentEfforts("gemini")).toEqual([]);
	});

	it("offers cursor-agent efforts only for models with a ladder", () => {
		expect(
			getAgentEfforts("cursor-agent", "claude-opus-4-8-high").map((e) => e.id),
		).toEqual(["low", "medium", "high", "xhigh", "max"]);
		expect(
			getAgentEfforts("cursor-agent", "claude-opus-5-high").map((e) => e.id),
		).toEqual(["low", "medium", "high"]);
		expect(
			getAgentEfforts("cursor-agent", "gpt-5.6-sol-medium").map((e) => e.id),
		).toEqual(["none", "low", "medium", "high", "xhigh", "max"]);
		expect(
			getAgentEfforts("cursor-agent", "kimi-k3-max").map((e) => e.id),
		).toEqual(["low", "high", "max"]);
		expect(getAgentEfforts("cursor-agent", "auto")).toEqual([]);
		expect(getAgentEfforts("cursor-agent", "composer-2.5")).toEqual([]);
		expect(getAgentEfforts("cursor-agent")).toEqual([]);
		expect(getAgentEfforts("cursor-agent", "gpt-9")).toEqual([]);
	});
});

describe("buildAgentModelArgs with effort", () => {
	it("offers Gemini 4 Argon and launches each supported Cursor effort", () => {
		const model = "gemini-4-argon-high";
		expect(
			getAgentModelSupport("cursor-agent")?.models.find(
				({ id }) => id === model,
			),
		).toEqual({ id: model, label: "Gemini 4 Argon", group: "Other" });
		expect(buildAgentModelArgs("cursor-agent", model)).toEqual([
			"--model",
			model,
		]);
		expect(getAgentEfforts("cursor-agent", model).map(({ id }) => id)).toEqual([
			"low",
			"medium",
			"high",
		]);
		for (const effort of ["low", "medium", "high"]) {
			const variant = `gemini-4-argon-${effort}`;
			expect(buildAgentModelArgs("cursor-agent", model, effort)).toEqual([
				"--model",
				variant,
			]);
			expect(buildAgentModelArgs("cursor-agent", variant)).toEqual([
				"--model",
				variant,
			]);
		}
	});

	it("swaps in the cursor-agent sibling id for the effort", () => {
		expect(
			buildAgentModelArgs("cursor-agent", "claude-opus-4-8-high", "low"),
		).toEqual(["--model", "claude-opus-4-8-low"]);
		expect(
			buildAgentModelArgs("cursor-agent", "gpt-5.3-codex", "medium"),
		).toEqual(["--model", "gpt-5.3-codex"]);
		expect(
			buildAgentModelArgs("cursor-agent", "gpt-5.3-codex", "xhigh"),
		).toEqual(["--model", "gpt-5.3-codex-xhigh"]);
		expect(
			buildAgentModelArgs("cursor-agent", "gpt-5.6-luna-medium", "none"),
		).toEqual(["--model", "gpt-5.6-luna-none"]);
		expect(
			buildAgentModelArgs("cursor-agent", "gpt-5.5-medium", "xhigh"),
		).toEqual(["--model", "gpt-5.5-extra-high"]);
		expect(
			buildAgentModelArgs("cursor-agent", "claude-opus-4-7-xhigh", "low"),
		).toEqual(["--model", "claude-opus-4-7-low"]);
	});

	it("keeps the default level when the model has no such effort", () => {
		expect(
			buildAgentModelArgs("cursor-agent", "claude-opus-5-high", "max"),
		).toEqual(["--model", "claude-opus-5-high"]);
		expect(buildAgentModelArgs("cursor-agent", "auto", "high")).toEqual([
			"--model",
			"auto",
		]);
		expect(buildAgentModelArgs("cursor-agent", "auto")).toEqual([
			"--model",
			"auto",
		]);
	});

	it("still launches a sibling id saved before it was folded into its family", () => {
		expect(
			buildAgentModelArgs("cursor-agent", "claude-fable-5-thinking-xhigh"),
		).toEqual(["--model", "claude-fable-5-thinking-xhigh"]);
		expect(buildAgentModelArgs("cursor-agent", "claude-opus-4-8-low")).toEqual([
			"--model",
			"claude-opus-4-8-low",
		]);
	});

	it("ignores effort for flag-based presets", () => {
		expect(buildAgentModelArgs("claude", "opus", "high")).toEqual([
			"--model",
			"opus",
		]);
	});
});

describe("buildAgentModeArgs", () => {
	it("starts OMP in plan-first mode", () => {
		expect(buildAgentModeArgs("omp", "plan")).toEqual(["--plan-yolo"]);
	});

	it("degrades unset and unsupported modes to the CLI default", () => {
		expect(buildAgentModeArgs("omp", undefined)).toEqual([]);
		expect(buildAgentModeArgs("omp", "bogus")).toEqual([]);
		expect(buildAgentModeArgs("pi", "plan")).toEqual([]);
		expect(buildAgentModeArgs("claude", "plan")).toEqual([]);
	});
});

describe("buildAgentModelEnv (vibe)", () => {
	it("returns VIBE_ACTIVE_MODEL for a valid vibe model", () => {
		expect(buildAgentModelEnv("vibe", "mistral-medium-3.5")).toEqual({
			VIBE_ACTIVE_MODEL: "mistral-medium-3.5",
		});
	});
	it("returns {} when no model is selected", () => {
		expect(buildAgentModelEnv("vibe", undefined)).toEqual({});
	});
	it("returns {} for a preset without modelEnv", () => {
		expect(buildAgentModelEnv("claude", "opus")).toEqual({});
	});
	it("keeps buildAgentModelArgs empty for vibe (no --model flag)", () => {
		expect(buildAgentModelArgs("vibe", "mistral-medium-3.5")).toEqual([]);
	});
	it("exposes a vibe model catalog", () => {
		expect(getAgentModelSupport("vibe")?.models.map((m) => m.id)).toEqual([
			"mistral-medium-3.5",
			"devstral-small",
		]);
	});
});

describe("Claude Opus 5.6 and Sonnet 5.6", () => {
	it.each([
		["claude", "claude-opus-5-6"],
		["claude", "claude-sonnet-5-6"],
		["opencode", "anthropic/claude-opus-5-6"],
		["opencode", "anthropic/claude-sonnet-5-6"],
		["omp", "anthropic/claude-opus-5-6"],
		["omp", "anthropic/claude-sonnet-5-6"],
	])("launches %s with its exact model id %s", (preset, model) => {
		expect(
			getAgentModelSupport(preset)?.models.some((entry) => entry.id === model),
		).toBe(true);
		expect(buildAgentModelArgs(preset, model)).toEqual(["--model", model]);
	});

	it.each(["opencode", "omp"])("makes Opus 5.6 the %s default", (preset) => {
		expect(getAgentModelSupport(preset)?.defaultModel).toBe(
			"anthropic/claude-opus-5-6",
		);
	});

	it("offers the 5.6 models in the cloud chat catalog", () => {
		const ids = SUPERSET_CHAT_MODELS.map((model) => model.id);
		expect(ids).toContain("anthropic/claude-opus-5-6");
		expect(ids).toContain("anthropic/claude-sonnet-5-6");
	});
});

describe("September 2026 model launches", () => {
	it.each([
		["codex", "gpt-6-astra"],
		["codex", "gpt-6-sol"],
		["codex", "gpt-6-luna"],
		["copilot", "claude-opus-5.5"],
		["copilot", "claude-fable-5.1"],
		["copilot", "claude-sonnet-5.5"],
		["copilot", "gpt-6-astra"],
		["copilot", "gpt-6-sol"],
		["copilot", "gpt-6-luna"],
		["gemini", "gemini-3.8-flash"],
		["gemini", "gemini-3.1-pro-preview"],
		["opencode", "anthropic/claude-sonnet-5"],
		["opencode", "google/gemini-3.8-flash"],
		["omp", "anthropic/claude-sonnet-5"],
	])("launches %s with its exact model id %s", (preset, model) => {
		expect(
			getAgentModelSupport(preset)?.models.some((entry) => entry.id === model),
		).toBe(true);
		expect(buildAgentModelArgs(preset, model)).toEqual(["--model", model]);
	});

	it.each([
		[
			"claude-opus-5-5-medium",
			"claude-opus-5-5",
			["low", "medium", "high", "xhigh", "max"],
		],
		["grok-4.7-high", "grok-4.7", ["low", "medium", "high", "xhigh"]],
		[
			"muse-spark-1.3-high",
			"muse-spark-1.3",
			["minimal", "low", "medium", "high", "xhigh", "max"],
		],
	] as const)("launches every supported Cursor effort for %s", (model, family, levels) => {
		expect(getAgentEfforts("cursor-agent", model).map(({ id }) => id)).toEqual([
			...levels,
		]);
		for (const effort of levels) {
			const variant = `${family}-${effort}`;
			expect(buildAgentModelArgs("cursor-agent", model, effort)).toEqual([
				"--model",
				variant,
			]);
		}
	});

	it("offers Sonnet 5 in the cloud chat catalog", () => {
		expect(
			SUPERSET_CHAT_MODELS.find(
				(model) => model.id === "anthropic/claude-sonnet-5",
			)?.provider,
		).toBe("Anthropic");
	});

	it("has unique ids within every agent catalog", () => {
		for (const { models } of AGENT_MODEL_SUPPORT) {
			expect(new Set(models.map(({ id }) => id)).size).toBe(models.length);
		}
	});
});

describe("resolveModel", () => {
	const lines = { claude: { a: "b", b: "c", x: "y", y: "x" } };

	it("sends an id with no line unchanged", () => {
		expect(resolveModel("claude", "fable", lines)).toEqual({
			modelId: "fable",
		});
	});

	it("follows lines to the last replacement and stops at a loop", () => {
		expect(resolveModel("claude", "a", lines)).toEqual({
			modelId: "c",
			replacedFrom: "a",
		});
		expect(resolveModel("claude", "x", lines).modelId).toBe("y");
	});
});

describe("resolveLaunchSelection", () => {
	it("offers Grok 4.x and 5 Beta offline and leaves Auto to the CLI", () => {
		const selection = resolveLaunchSelection({ presetId: "grok", saved: {} });
		expect(selection.model).toEqual({ id: "default", label: "Auto" });
		expect(selection.launchModel).toBeNull();
		expect(selection.launchEffort).toBeNull();
		expect(selection.models).toEqual([
			{ id: "default", label: "Auto" },
			{ id: "grok-5-beta", label: "Grok 5 Beta" },
			{ id: "grok-4.7", label: "Grok 4.7" },
			{ id: "grok-4.6", label: "Grok 4.6" },
			{ id: "grok-4.5", label: "Grok 4.5" },
		]);
	});

	it("launches Grok 4.7 when the account has no Grok 5 Beta access", () => {
		expect(getAgentModelListing("grok")).toEqual({
			via: "acp",
			args: ["agent", "stdio"],
		});
		const grok47 = { id: "grok-4.7", label: "Grok 4.7" };
		const selection = resolveLaunchSelection({
			presetId: "grok",
			saved: { model: grok47.id, effort: "xhigh" },
			catalog: { availability: "reported", models: [grok47] },
		});
		expect(selection.models).toEqual([
			{ id: "default", label: "Auto" },
			grok47,
		]);
		expect(selection.launchModel).toBe(grok47.id);
		expect(selection.launchEffort).toBe("xhigh");
		expect(selection.efforts.map(({ id }) => id)).toEqual([
			"low",
			"medium",
			"high",
			"xhigh",
		]);
	});

	it("offers Grok 5 Beta max only when the runtime lists it", () => {
		const saved = { model: "grok-5-beta", effort: "max" };
		const offline = resolveLaunchSelection({ presetId: "grok", saved });
		expect(offline.launchEffort).toBe("high");
		const beta = {
			id: saved.model,
			label: "Grok 5 Beta",
			efforts: [{ id: "max", label: "Max" }],
		};
		const reported = resolveLaunchSelection({
			presetId: "grok",
			saved,
			catalog: { availability: "reported", models: [beta] },
		});
		expect(reported.launchEffort).toBe("max");
	});

	it("drops xHigh when switching from Grok 4.6 to 4.5", () => {
		const selection = resolveLaunchSelection({
			presetId: "grok",
			saved: { model: "grok-4.5", effort: "xhigh" },
		});
		expect(selection.efforts.map(({ id }) => id)).toEqual([
			"low",
			"medium",
			"high",
		]);
		expect(selection.launchModel).toBe("grok-4.5");
		expect(selection.launchEffort).toBe("high");
	});

	it("offers only Auto when Grok reports no named models", () => {
		const selection = resolveLaunchSelection({
			presetId: "grok",
			saved: {},
			catalog: { availability: "reported", models: [] },
		});
		expect(selection.models).toEqual([{ id: "default", label: "Auto" }]);
		expect(selection.launchModel).toBeNull();
		expect(selection.launchEffort).toBeNull();
	});

	it("leaves the configured model alone after explicitly picking Auto", () => {
		const selection = resolveLaunchSelection({
			presetId: "grok",
			saved: { model: "default", effort: "high" },
		});
		expect(selection.launchModel).toBeNull();
		expect(selection.launchEffort).toBeNull();
	});

	it("keeps Auto when ACP only reports concrete models", () => {
		const beta = { id: "grok-5-beta", label: "Grok 5 Beta" };
		const catalog = {
			availability: "reported" as const,
			models: [beta],
			defaultModel: beta,
		};
		const launch = (model?: string) =>
			resolveLaunchSelection({ presetId: "grok", saved: { model }, catalog });
		const automatic = { id: "default", label: "Auto" };
		expect(launch()).toMatchObject({
			model: automatic,
			models: [automatic, beta],
			launchModel: null,
			launchEffort: null,
		});
		expect(launch(beta.id)).toMatchObject({
			models: [automatic, beta],
			launchModel: beta.id,
			launchEffort: "high",
		});
	});

	it("picks our default model and effort when nothing is saved", () => {
		const selection = resolveLaunchSelection({ presetId: "claude", saved: {} });
		expect(selection.model?.id).toBe("opus");
		expect(selection.effort?.id).toBe("high");
	});

	it("uses a saved model as written, listed or not", () => {
		const listed = resolveLaunchSelection({
			presetId: "claude",
			saved: { model: "sonnet", effort: "low" },
		});
		expect(listed.model?.id).toBe("sonnet");
		expect(listed.effort?.id).toBe("low");
		const unlisted = resolveLaunchSelection({
			presetId: "claude",
			saved: { model: "claude-next" },
		});
		expect(unlisted.model).toEqual({ id: "claude-next", label: "claude-next" });
		expect(unlisted.models?.at(-1)?.id).toBe("claude-next");
	});

	it("falls back to the agent's own model when it does not list our default", () => {
		const selection = resolveLaunchSelection({
			presetId: "codex",
			saved: {},
			catalog: {
				models: [
					{ id: "gpt-a", label: "A" },
					{ id: "gpt-b", label: "B" },
				],
				defaultModel: { id: "gpt-b", label: "B" },
			},
		});
		expect(selection.model?.id).toBe("gpt-b");
	});

	it("names an unsaved model only when the agent reported its list", () => {
		const models = [{ id: "opus", label: "Opus" }];
		const launch = (saved: { model?: string }, availability?: "reported") =>
			resolveLaunchSelection({
				presetId: "claude",
				saved,
				catalog: { models, availability },
			}).launchModel;
		expect(launch({})).toBeNull();
		expect(launch({}, "reported")).toBe("opus");
		expect(launch({ model: "sonnet" })).toBe("sonnet");
	});

	it("offers the first listed model when neither default is known", () => {
		const selection = resolveLaunchSelection({
			presetId: "codex",
			saved: {},
			catalog: { models: [{ id: "gpt-a", label: "A" }] },
		});
		expect(selection.model?.id).toBe("gpt-a");
	});

	it("uses the levels the agent reported for the model", () => {
		const selection = resolveLaunchSelection({
			presetId: "codex",
			saved: { effort: "max" },
			catalog: {
				models: [
					{
						id: "gpt-6.3-astra",
						label: "Astra",
						efforts: [
							{ id: "low", label: "Low" },
							{ id: "medium", label: "Medium" },
						],
					},
				],
			},
		});
		expect(selection.efforts.map((effort) => effort.id)).toEqual([
			"low",
			"medium",
		]);
		expect(selection.effort).toBeNull();
	});

	it("offers efforts but no model for an agent without models", () => {
		const selection = resolveLaunchSelection({ presetId: "amp", saved: {} });
		expect(selection.models).toBeUndefined();
		expect(selection.model).toBeNull();
		expect(selection.effort?.id).toBe("high");
	});
});
