export * from "./model-catalog";

import type {
	AgentModelCatalog,
	CatalogEffort,
	CatalogModel,
	CatalogVariant,
} from "./model-catalog";
/**
 * Bundled per-agent model, effort, and launch-mode fallbacks for the
 * workspace-create pickers.
 *
 * Entries are keyed by terminal-agent presetId (see
 * `builtin-terminal-agents.ts`). Agents absent from this list don't support
 * model selection and render no picker. Model ids are the exact values the CLI
 * accepts after `modelFlag` (opencode requires `provider/model`, so the
 * provider is baked into the id).
 * The virtual `omp` preset is resolved from the configured executable so OMP
 * options never leak onto the legacy `pi` CLI.
 *
 * Live model discovery takes precedence where the harness supports it.
 * These lists keep older hosts and offline pickers usable.
 */

export interface AgentModelOption {
	id: string;
	label: string;
	/**
	 * Optional section header this option sits under in the picker. Options
	 * without one render flat, so a catalog only pays for grouping when its
	 * list has more than one kind of entry in it.
	 */
	group?: string;
	variant?: CatalogVariant;
}

/**
 * Split a catalog into the picks a menu shows inline and the groups it keeps
 * a level down. Inline is everything up to and including the first group —
 * the aliases that track the newest release — and every later group gets a
 * row of its own that opens that group: a dozen pinned versions would bury
 * the four picks almost everyone wants.
 */
export function splitModelCatalog(models: readonly AgentModelOption[]): {
	inline: AgentModelOption[];
	groups: string[];
} {
	const firstGroup = models.find((option) => option.group)?.group;
	const inline = models.filter(
		(option) => !option.group || option.group === firstGroup,
	);
	const groups: string[] = [];
	for (const option of models) {
		if (
			option.group &&
			option.group !== firstGroup &&
			!groups.includes(option.group)
		) {
			groups.push(option.group);
		}
	}
	return { inline, groups };
}

export interface AgentModelSupport {
	presetId: string;
	modelFlag: string | null;
	/**
	 * Env var that carries the model when the CLI has no model flag (e.g. Vibe's
	 * `VIBE_ACTIVE_MODEL`). Mutually exclusive with `modelFlag` in practice.
	 */
	modelEnv?: string;
	models: AgentModelOption[];
	/** A bundled model, or null to leave the agent's model and effort alone. */
	defaultModel: string | null;
}

export interface SupersetChatModel extends AgentModelOption {
	provider: string;
}

/**
 * Canonical model catalog served by the cloud `tRPC chat.getModels`.
 */
export const SUPERSET_CHAT_MODELS: readonly SupersetChatModel[] = [
	{ id: "anthropic/claude-opus-5-6", label: "Opus 5.6", provider: "Anthropic" },
	{ id: "anthropic/claude-opus-5-5", label: "Opus 5.5", provider: "Anthropic" },
	{ id: "anthropic/claude-opus-5", label: "Opus 5", provider: "Anthropic" },
	{ id: "anthropic/claude-opus-4-8", label: "Opus 4.8", provider: "Anthropic" },
	{ id: "anthropic/claude-opus-4-7", label: "Opus 4.7", provider: "Anthropic" },
	{
		id: "anthropic/claude-fable-5-2",
		label: "Fable 5.2",
		provider: "Anthropic",
	},
	{
		id: "anthropic/claude-fable-5-1",
		label: "Fable 5.1",
		provider: "Anthropic",
	},
	{ id: "anthropic/claude-fable-5", label: "Fable 5", provider: "Anthropic" },
	{
		id: "anthropic/claude-sonnet-5-6",
		label: "Sonnet 5.6",
		provider: "Anthropic",
	},
	{
		id: "anthropic/claude-sonnet-5-5",
		label: "Sonnet 5.5",
		provider: "Anthropic",
	},
	{ id: "anthropic/claude-sonnet-5", label: "Sonnet 5", provider: "Anthropic" },
	{
		id: "anthropic/claude-sonnet-4-6",
		label: "Sonnet 4.6",
		provider: "Anthropic",
	},
	{
		id: "anthropic/claude-haiku-4-5",
		label: "Haiku 4.5",
		provider: "Anthropic",
	},
	{ id: "openai/gpt-6.3-astra", label: "GPT-6.3 Astra", provider: "OpenAI" },
	{ id: "openai/gpt-6.2-astra", label: "GPT-6.2 Astra", provider: "OpenAI" },
	{ id: "openai/gpt-6.2-sol", label: "GPT-6.2 Sol", provider: "OpenAI" },
	{ id: "openai/gpt-6.1-sol", label: "GPT-6.1 Sol", provider: "OpenAI" },
	{ id: "openai/gpt-6-astra", label: "GPT-6 Astra", provider: "OpenAI" },
	{ id: "openai/gpt-6-sol", label: "GPT-6 Sol", provider: "OpenAI" },
	{ id: "openai/gpt-6-luna", label: "GPT-6 Luna", provider: "OpenAI" },
	{ id: "openai/gpt-5.6-sol", label: "GPT-5.6 Sol", provider: "OpenAI" },
	{
		id: "openai/gpt-5.6-terra",
		label: "GPT-5.6 Terra",
		provider: "OpenAI",
	},
	{ id: "openai/gpt-5.6-luna", label: "GPT-5.6 Luna", provider: "OpenAI" },
	{ id: "openai/gpt-5.5", label: "GPT-5.5", provider: "OpenAI" },
];

const LATEST_GROUP = "Latest";
export const PINNED_GROUP = "Pinned releases";
const CURSOR_ANTHROPIC_GROUP = "Anthropic";
const CURSOR_OPENAI_GROUP = "OpenAI";
const CURSOR_OTHER_GROUP = "Other";

export const AGENT_MODEL_SUPPORT: readonly AgentModelSupport[] = [
	{
		presetId: "claude",
		defaultModel: "opus",
		modelFlag: "--model",
		models: [
			// Aliases track whatever the CLI considers newest in each family;
			// the pinned ids stay on one model release, which is what teams
			// standardising on a known model need. The group headers carry
			// that distinction so the labels don't have to.
			{ id: "fable", label: "Fable", group: LATEST_GROUP },
			{ id: "opus", label: "Opus", group: LATEST_GROUP },
			{ id: "sonnet", label: "Sonnet", group: LATEST_GROUP },
			{ id: "haiku", label: "Haiku", group: LATEST_GROUP },
			{ id: "claude-fable-5-2", label: "Fable 5.2", group: PINNED_GROUP },
			{ id: "claude-fable-5-1", label: "Fable 5.1", group: PINNED_GROUP },
			{ id: "claude-fable-5", label: "Fable 5", group: PINNED_GROUP },
			{ id: "claude-opus-5-6", label: "Opus 5.6", group: PINNED_GROUP },
			{ id: "claude-opus-5-5", label: "Opus 5.5", group: PINNED_GROUP },
			{ id: "claude-opus-5", label: "Opus 5", group: PINNED_GROUP },
			{ id: "claude-sonnet-5-6", label: "Sonnet 5.6", group: PINNED_GROUP },
			{ id: "claude-sonnet-5-5", label: "Sonnet 5.5", group: PINNED_GROUP },
			{ id: "claude-sonnet-5", label: "Sonnet 5", group: PINNED_GROUP },
			{ id: "claude-opus-4-8", label: "Opus 4.8", group: PINNED_GROUP },
			{ id: "claude-opus-4-7", label: "Opus 4.7", group: PINNED_GROUP },
			{ id: "claude-opus-4-6", label: "Opus 4.6", group: PINNED_GROUP },
			{ id: "claude-opus-4-5", label: "Opus 4.5", group: PINNED_GROUP },
			{ id: "claude-sonnet-4-6", label: "Sonnet 4.6", group: PINNED_GROUP },
			{ id: "claude-haiku-4-5", label: "Haiku 4.5", group: PINNED_GROUP },
		],
	},
	{
		presetId: "codex",
		defaultModel: "gpt-6.3-astra",
		modelFlag: "--model",
		models: [
			// Availability is account-dependent; ids and order follow Codex's
			// live catalog (`codex app-server` → `model/list`, codex 0.177.1).
			{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" },
			{ id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
			{ id: "gpt-6.2-astra", label: "GPT-6.2 Astra" },
			{ id: "gpt-6.1-terra", label: "GPT-6.1 Terra" },
			{ id: "gpt-6.1-sol", label: "GPT-6.1 Sol" },
			{ id: "gpt-6-astra", label: "GPT-6 Astra" },
			{ id: "gpt-6-sol", label: "GPT-6 Sol" },
			{ id: "gpt-6-luna", label: "GPT-6 Luna" },
			{ id: "gpt-5.6-sol", label: "GPT-5.6 Sol" },
			{ id: "gpt-5.6-terra", label: "GPT-5.6 Terra" },
			{ id: "gpt-5.6-luna", label: "GPT-5.6 Luna" },
		],
	},
	{
		presetId: "gemini",
		defaultModel: "gemini-3.1-pro-preview",
		modelFlag: "--model",
		models: [
			{ id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
			{ id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview" },
			{ id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
			{ id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
		],
	},
	{
		presetId: "agy",
		defaultModel: "gemini-3.8-flash",
		modelFlag: "--model",
		models: [
			// Family ids; `--effort` picks the level. The catalog is
			// account-dependent and agy rejects ids the account lacks. Verified
			// against `agy models` (agy 1.4.10, 2026-10-29) except the Gemini 4
			// models, whose family and level ids ship in the binary (Carbon and
			// Hydrogen since agy 1.4.11) but need a plan that includes them.
			{ id: "gemini-4-neon", label: "Gemini 4 Neon" },
			{ id: "gemini-4-carbon", label: "Gemini 4 Carbon" },
			{ id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
			{ id: "gemini-4-argon", label: "Gemini 4 Argon" },
			{ id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
			{ id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
			{ id: "claude-opus-4-6-thinking", label: "Claude Opus 4.6" },
			{ id: "gpt-oss-120b", label: "GPT-OSS 120B" },
		],
	},
	{
		presetId: "grok",
		defaultModel: null,
		modelFlag: "--model",
		models: [
			{ id: "grok-5-beta", label: "Grok 5 Beta" },
			{ id: "grok-4.7", label: "Grok 4.7" },
		],
	},
	{
		presetId: "copilot",
		defaultModel: "auto",
		modelFlag: "--model",
		models: [
			{ id: "auto", label: "Auto" },
			{ id: "claude-opus-5.5", label: "Claude Opus 5.5" },
			{ id: "claude-opus-5", label: "Claude Opus 5" },
			{ id: "claude-fable-5.2", label: "Claude Fable 5.2" },
			{ id: "claude-fable-5.1", label: "Claude Fable 5.1" },
			{ id: "claude-sonnet-5.5", label: "Claude Sonnet 5.5" },
			{ id: "claude-sonnet-5", label: "Claude Sonnet 5" },
			{ id: "claude-sonnet-4.6", label: "Claude Sonnet 4.6" },
			{ id: "claude-haiku-4.5", label: "Claude Haiku 4.5" },
			{ id: "gpt-6-astra", label: "GPT-6 Astra" },
			{ id: "gpt-6-sol", label: "GPT-6 Sol" },
			{ id: "gpt-6-luna", label: "GPT-6 Luna" },
			{ id: "gpt-5.6-sol", label: "GPT-5.6 Sol" },
			{ id: "gpt-5.6-terra", label: "GPT-5.6 Terra" },
			{ id: "gpt-5.6-luna", label: "GPT-5.6 Luna" },
			{ id: "gpt-5.3-codex", label: "Codex 5.3" },
			{ id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
			{ id: "grok-4.7", label: "Grok 4.7" },
			{ id: "kimi-k3", label: "Kimi K3" },
			{ id: "claude-fable-5", label: "Claude Fable 5" },
			{ id: "claude-sonnet-4.5", label: "Claude Sonnet 4.5" },
			{ id: "gpt-5.1", label: "GPT-5.1" },
		],
	},
	{
		presetId: "cursor-agent",
		defaultModel: "auto",
		modelFlag: "--model",
		models: [
			// cursor-agent has no effort flag: every effort level is its own
			// model id, and these are each family's default level. The effort
			// picker swaps in the sibling id (`CURSOR_EFFORT_VARIANTS`). Ids
			// verified against a live account's `--list-models` (2026-09-26);
			// the list is account-dependent and unknown ids are rejected by
			// the CLI, not silently ignored. "auto" is the only id free-plan
			// accounts can use (besides composer) — named models fail there
			// with "Named models unavailable", so keep an explicit working
			// choice in the picker.
			{ id: "auto", label: "Auto" },
			{ id: "composer-2.5", label: "Composer 2.5" },
			{
				id: "claude-opus-5-5-medium",
				label: "Opus 5.5",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "claude-fable-5-1-thinking-high",
				label: "Fable 5.1",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "claude-fable-5-thinking-high",
				label: "Fable 5",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "claude-opus-5-high",
				label: "Opus 5",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "claude-sonnet-5-thinking-high",
				label: "Sonnet 5",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "claude-opus-4-8-high",
				label: "Opus 4.8",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "claude-opus-4-7-xhigh",
				label: "Opus 4.7",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "claude-4.6-sonnet-medium",
				label: "Sonnet 4.6",
				group: CURSOR_ANTHROPIC_GROUP,
			},
			{
				id: "gpt-5.6-sol-medium",
				label: "GPT-5.6 Sol",
				group: CURSOR_OPENAI_GROUP,
			},
			{
				id: "gpt-5.6-terra-medium",
				label: "GPT-5.6 Terra",
				group: CURSOR_OPENAI_GROUP,
			},
			{
				id: "gpt-5.6-luna-medium",
				label: "GPT-5.6 Luna",
				group: CURSOR_OPENAI_GROUP,
			},
			{ id: "gpt-5.5-medium", label: "GPT-5.5", group: CURSOR_OPENAI_GROUP },
			{ id: "gpt-5.4-medium", label: "GPT-5.4", group: CURSOR_OPENAI_GROUP },
			{ id: "gpt-5.3-codex", label: "Codex 5.3", group: CURSOR_OPENAI_GROUP },
			{
				id: "gemini-4-argon-high",
				label: "Gemini 4 Argon",
				group: CURSOR_OTHER_GROUP,
			},
			{
				id: "gemini-3.8-flash-high",
				label: "Gemini 3.8 Flash",
				group: CURSOR_OTHER_GROUP,
			},
			{
				id: "cursor-grok-4.6-high",
				label: "Grok 4.6",
				group: CURSOR_OTHER_GROUP,
			},
			{ id: "grok-4.7-high", label: "Grok 4.7", group: CURSOR_OTHER_GROUP },
			{
				id: "muse-spark-1.3-high",
				label: "Muse Spark 1.3",
				group: CURSOR_OTHER_GROUP,
			},
			{ id: "kimi-k3-max", label: "Kimi K3", group: CURSOR_OTHER_GROUP },
			{ id: "glm-5.2-high", label: "GLM 5.2", group: CURSOR_OTHER_GROUP },
		],
	},
	{
		presetId: "opencode",
		defaultModel: "anthropic/claude-opus-5-6",
		modelFlag: "--model",
		models: [
			// openai ids verified against `opencode models` (2026-08-05), which
			// no longer lists the old `openai/gpt-5`. anthropic ids follow the
			// same models.dev catalog but need an authed anthropic provider to
			// appear in that listing; `claude-fable-5-1` was checked against
			// models.dev directly (2026-09-01), the gpt-6 family likewise
			// (2026-09-23), `claude-fable-5-2` and the gpt-6.2 family likewise
			// (2026-11-17), `gpt-6.3-astra` likewise (2026-12-12),
			// `claude-opus-5-6` and `claude-sonnet-5-6` likewise (2026-12-21).
			{ id: "anthropic/claude-opus-5-6", label: "Claude Opus 5.6" },
			{ id: "anthropic/claude-opus-5-5", label: "Claude Opus 5.5" },
			{ id: "anthropic/claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
			{ id: "anthropic/claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
			{ id: "anthropic/claude-sonnet-5", label: "Claude Sonnet 5" },
			{ id: "anthropic/claude-opus-5", label: "Claude Opus 5" },
			{ id: "anthropic/claude-fable-5-2", label: "Claude Fable 5.2" },
			{ id: "anthropic/claude-fable-5-1", label: "Claude Fable 5.1" },
			{ id: "anthropic/claude-fable-5", label: "Claude Fable 5" },
			{ id: "anthropic/claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
			{ id: "anthropic/claude-sonnet-4-5", label: "Claude Sonnet 4.5" },
			{ id: "google/gemini-3.8-flash", label: "Gemini 3.8 Flash" },
			{ id: "openai/gpt-6.3-astra", label: "GPT-6.3 Astra" },
			{ id: "openai/gpt-6.2-astra", label: "GPT-6.2 Astra" },
			{ id: "openai/gpt-6.2-sol", label: "GPT-6.2 Sol" },
			{ id: "openai/gpt-6-astra", label: "GPT-6 Astra" },
			{ id: "openai/gpt-6-sol", label: "GPT-6 Sol" },
			{ id: "openai/gpt-6-luna", label: "GPT-6 Luna" },
			{ id: "openai/gpt-5.6-sol", label: "GPT-5.6 Sol" },
			{ id: "openai/gpt-5.6-terra", label: "GPT-5.6 Terra" },
			{ id: "openai/gpt-5.6-luna", label: "GPT-5.6 Luna" },
		],
	},
	{
		presetId: "omp",
		defaultModel: "anthropic/claude-opus-5-6",
		modelFlag: "--model",
		models: [
			// OMP accepts configured role aliases as well as exact
			// provider/model selectors. Exact ids verified against
			// `omp models --json` in OMP 18.0.1; `claude-fable-5-1` against the
			// catalog bundled in OMP 18.1.2; the gpt-6 family against
			// pi-catalog 18.2.11; `claude-fable-5-2` against pi-catalog 18.18.5;
			// `claude-opus-5-6` and `claude-sonnet-5-6` against pi-catalog 19.8.7.
			{ id: "@smol", label: "Configured fast model" },
			{ id: "@slow", label: "Configured slow model" },
			{ id: "@plan", label: "Configured plan model" },
			{ id: "anthropic/claude-opus-5-6", label: "Claude Opus 5.6" },
			{ id: "anthropic/claude-opus-5-5", label: "Claude Opus 5.5" },
			{ id: "anthropic/claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
			{ id: "anthropic/claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
			{ id: "anthropic/claude-sonnet-5", label: "Claude Sonnet 5" },
			{ id: "anthropic/claude-opus-5", label: "Claude Opus 5" },
			{ id: "anthropic/claude-fable-5-2", label: "Claude Fable 5.2" },
			{ id: "anthropic/claude-fable-5-1", label: "Claude Fable 5.1" },
			{ id: "anthropic/claude-fable-5", label: "Claude Fable 5" },
			{
				id: "anthropic/claude-sonnet-4-6",
				label: "Claude Sonnet 4.6",
			},
			{ id: "openai-codex/gpt-6-astra", label: "GPT-6 Astra" },
			{ id: "openai-codex/gpt-6-sol", label: "GPT-6 Sol" },
			{ id: "openai-codex/gpt-6-luna", label: "GPT-6 Luna" },
			{ id: "openai-codex/gpt-5.6-sol", label: "GPT-5.6 Sol" },
			{ id: "openai-codex/gpt-5.6-terra", label: "GPT-5.6 Terra" },
			{ id: "openai-codex/gpt-5.6-luna", label: "GPT-5.6 Luna" },
		],
	},
	{
		presetId: "pdev",
		defaultModel: "pdev/auto",
		modelFlag: "--model",
		models: [
			{ id: "pdev/auto", label: "Auto" },
			{ id: "pdev/claude", label: "Claude" },
			{ id: "pdev/fun", label: "Fun" },
			{ id: "pdev/writing", label: "Writing" },
			{ id: "pdev/free", label: "Free" },
		],
	},
	{
		presetId: "vibe",
		defaultModel: "mistral-medium-3.5",
		modelFlag: null,
		modelEnv: "VIBE_ACTIVE_MODEL",
		models: [
			{ id: "mistral-medium-3.5", label: "Mistral Medium 3.5" },
			{ id: "devstral-small", label: "Devstral Small" },
		],
	},
];

export interface AgentEffortOption extends AgentModelOption {
	/**
	 * Model ids that accept this effort, when only some do. Absent means every
	 * model the agent offers takes it. Codex's `ultra` is missing on its Luna
	 * models, so the picker only offers it next to a model that has it.
	 */
	models?: readonly string[];
}

export interface AgentEffortSupport {
	presetId: string;
	/**
	 * Flag that carries the effort. `null` when the CLI has none and effort
	 * instead selects a sibling model id via `modelVariants`.
	 */
	effortFlag: string | null;
	/**
	 * Prepended to the selected effort id to form the flag's value token.
	 * Codex has no dedicated effort flag, so effort rides a config override:
	 * `-c model_reasoning_effort=high`.
	 */
	effortValuePrefix?: string;
	efforts: AgentEffortOption[];
	/**
	 * Curated model id → effort id → model id to launch instead. cursor-agent
	 * publishes one model id per effort level (`claude-opus-4-8-low`), so the
	 * effort rewrites the `--model` token and only models with a ladder here
	 * offer an effort at all.
	 */
	modelVariants?: Readonly<Record<string, Readonly<Record<string, string>>>>;
	/**
	 * Offer effort only next to a curated model. The agent's own default model
	 * is unknown here and may reject the flag (agy's Claude models do).
	 */
	requiresModel?: boolean;
	/** The runtime lists levels per model, and its list wins over `efforts`. */
	reportsModelEfforts?: boolean;
}

export interface AgentModeOption extends AgentModelOption {
	/** Exact argv tokens appended when this mode is selected. */
	args: string[];
}

export interface AgentModeSupport {
	presetId: string;
	modes: AgentModeOption[];
}

/**
 * cursor-agent model ids for each effort level of one family. Every level is
 * `<family>-<level>` except where `overrides` says otherwise (Codex 5.3's
 * medium is the bare `gpt-5.3-codex`). Verified against `--list-models`
 * (cursor-agent 2026.08.11); the CLI's bracket override syntax
 * (`model[effort=high]`) is rejected by its model validator, so sibling ids
 * are the only route.
 */
function cursorEffortVariants(
	family: string,
	levels: readonly string[],
	overrides: Readonly<Record<string, string>> = {},
): Readonly<Record<string, string>> {
	return Object.fromEntries(
		levels.map((level) => [level, overrides[level] ?? `${family}-${level}`]),
	);
}

const CURSOR_CLAUDE_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
const CURSOR_GPT_LEVELS = [
	"none",
	"low",
	"medium",
	"high",
	"xhigh",
	"max",
] as const;

const CURSOR_EFFORT_VARIANTS: Readonly<
	Record<string, Readonly<Record<string, string>>>
> = {
	"claude-opus-5-5-medium": cursorEffortVariants(
		"claude-opus-5-5",
		CURSOR_CLAUDE_LEVELS,
	),
	"grok-4.7-high": cursorEffortVariants("grok-4.7", [
		"low",
		"medium",
		"high",
		"xhigh",
	]),
	"muse-spark-1.3-high": cursorEffortVariants("muse-spark-1.3", [
		"minimal",
		"low",
		"medium",
		"high",
		"xhigh",
		"max",
	]),
	"claude-fable-5-1-thinking-high": cursorEffortVariants(
		"claude-fable-5-1-thinking",
		CURSOR_CLAUDE_LEVELS,
	),
	"claude-fable-5-thinking-high": cursorEffortVariants(
		"claude-fable-5-thinking",
		CURSOR_CLAUDE_LEVELS,
	),
	// Opus 5 without thinking only goes up to high; xhigh and max exist on
	// its thinking sibling, which is a different model in Cursor's catalog.
	"claude-opus-5-high": cursorEffortVariants("claude-opus-5", [
		"low",
		"medium",
		"high",
	]),
	"claude-sonnet-5-thinking-high": cursorEffortVariants(
		"claude-sonnet-5-thinking",
		CURSOR_CLAUDE_LEVELS,
	),
	"claude-opus-4-8-high": cursorEffortVariants(
		"claude-opus-4-8",
		CURSOR_CLAUDE_LEVELS,
	),
	"claude-opus-4-7-xhigh": cursorEffortVariants(
		"claude-opus-4-7",
		CURSOR_CLAUDE_LEVELS,
	),
	"gpt-5.6-sol-medium": cursorEffortVariants("gpt-5.6-sol", CURSOR_GPT_LEVELS),
	"gpt-5.6-terra-medium": cursorEffortVariants(
		"gpt-5.6-terra",
		CURSOR_GPT_LEVELS,
	),
	"gpt-5.6-luna-medium": cursorEffortVariants(
		"gpt-5.6-luna",
		CURSOR_GPT_LEVELS,
	),
	// GPT-5.5 spells its top level out ("extra-high") where every other
	// family uses "xhigh".
	"gpt-5.5-medium": cursorEffortVariants(
		"gpt-5.5",
		["none", "low", "medium", "high", "xhigh"],
		{ xhigh: "gpt-5.5-extra-high" },
	),
	"gpt-5.4-medium": cursorEffortVariants("gpt-5.4", [
		"low",
		"medium",
		"high",
		"xhigh",
	]),
	"gpt-5.3-codex": cursorEffortVariants(
		"gpt-5.3-codex",
		["low", "medium", "high", "xhigh"],
		{ medium: "gpt-5.3-codex" },
	),
	"gemini-4-argon-high": cursorEffortVariants("gemini-4-argon", [
		"low",
		"medium",
		"high",
	]),
	"gemini-3.8-flash-high": cursorEffortVariants("gemini-3.8-flash", [
		"low",
		"medium",
		"high",
	]),
	"cursor-grok-4.6-high": cursorEffortVariants("cursor-grok-4.6", [
		"low",
		"medium",
		"high",
		"xhigh",
	]),
	"kimi-k3-max": cursorEffortVariants("kimi-k3", ["low", "high", "max"]),
	"glm-5.2-high": cursorEffortVariants("glm-5.2", ["high", "max"]),
};

const AGY_EFFORT_MODELS = [
	"gemini-4-neon",
	"gemini-4-carbon",
	"gemini-4-hydrogen",
	"gemini-4-argon",
	"gemini-3.8-flash",
] as const;

const GROK_EFFORT_MODELS = ["grok-5-beta", "grok-4.7"] as const;

const PI_THINKING_LEVELS: AgentModelOption[] = [
	{ id: "off", label: "Off" },
	{ id: "minimal", label: "Minimal" },
	{ id: "low", label: "Low" },
	{ id: "medium", label: "Medium" },
	{ id: "high", label: "High" },
	{ id: "xhigh", label: "xHigh" },
];

/**
 * Curated per-agent reasoning-effort catalogs, mirroring
 * `AGENT_MODEL_SUPPORT`. Flags and accepted values were verified against each
 * CLI's `--help` (or its own validator) — agents absent from this list
 * (gemini, opencode, droid, superset chat) expose no effort control on their
 * interactive launch command.
 */
export const AGENT_EFFORT_SUPPORT: readonly AgentEffortSupport[] = [
	{
		presetId: "claude",
		effortFlag: "--effort",
		efforts: [
			{ id: "low", label: "Low" },
			{ id: "medium", label: "Medium" },
			{ id: "high", label: "High" },
			{ id: "xhigh", label: "xHigh" },
			{ id: "max", label: "Max" },
		],
	},
	{
		presetId: "amp",
		effortFlag: "--effort",
		efforts: [
			{ id: "none", label: "None" },
			{ id: "minimal", label: "Minimal" },
			{ id: "low", label: "Low" },
			{ id: "medium", label: "Medium" },
			{ id: "high", label: "High" },
			{ id: "xhigh", label: "xHigh" },
			{ id: "max", label: "Max" },
		],
	},
	{
		presetId: "codex",
		effortFlag: "-c",
		effortValuePrefix: "model_reasoning_effort=",
		reportsModelEfforts: true,
		efforts: [
			{ id: "low", label: "Low" },
			{ id: "medium", label: "Medium" },
			{ id: "high", label: "High" },
			{ id: "xhigh", label: "xHigh" },
			{ id: "max", label: "Max" },
			// The Luna models stop at `max` (Codex's live model catalog).
			{
				id: "ultra",
				label: "Ultra",
				models: [
					"gpt-6.3-astra",
					"gpt-6.2-sol",
					"gpt-6.2-astra",
					"gpt-6.1-terra",
					"gpt-6.1-sol",
					"gpt-6-astra",
					"gpt-6-sol",
					"gpt-5.6-sol",
					"gpt-5.6-terra",
				],
			},
			{
				id: "persistent",
				label: "Persistent",
				models: ["gpt-6.3-astra"],
			},
		],
	},
	{
		presetId: "mastracode",
		effortFlag: "--thinking-level",
		efforts: [
			{ id: "off", label: "Off" },
			{ id: "low", label: "Low" },
			{ id: "medium", label: "Medium" },
			{ id: "high", label: "High" },
			{ id: "xhigh", label: "xHigh" },
		],
	},
	{
		presetId: "pi",
		effortFlag: "--thinking",
		efforts: [...PI_THINKING_LEVELS],
	},
	{
		presetId: "omp",
		effortFlag: "--thinking",
		efforts: [...PI_THINKING_LEVELS],
	},
	{
		presetId: "pdev",
		effortFlag: "--thinking",
		efforts: [...PI_THINKING_LEVELS, { id: "max", label: "Max" }],
	},
	{
		// Only Gemini models take `--effort`; agy rejects it on the others.
		presetId: "agy",
		effortFlag: "--effort",
		requiresModel: true,
		efforts: [
			{ id: "low", label: "Low", models: AGY_EFFORT_MODELS },
			{ id: "medium", label: "Medium", models: AGY_EFFORT_MODELS },
			{ id: "high", label: "High", models: AGY_EFFORT_MODELS },
			{
				id: "xhigh",
				label: "xHigh",
				models: ["gemini-4-neon", "gemini-4-hydrogen"],
			},
		],
	},
	{
		presetId: "grok",
		effortFlag: "--effort",
		requiresModel: true,
		// Grok Build 2.0.31 rejects max unless the account's model lists it.
		efforts: [
			{ id: "low", label: "Low", models: GROK_EFFORT_MODELS },
			{ id: "medium", label: "Medium", models: GROK_EFFORT_MODELS },
			{ id: "high", label: "High", models: GROK_EFFORT_MODELS },
			{ id: "xhigh", label: "xHigh", models: ["grok-4.7"] },
		],
	},
	{
		presetId: "copilot",
		effortFlag: "--effort",
		efforts: [
			{ id: "low", label: "Low" },
			{ id: "medium", label: "Medium" },
			{ id: "high", label: "High" },
			{ id: "xhigh", label: "xHigh" },
		],
	},
	{
		presetId: "cursor-agent",
		effortFlag: null,
		efforts: [
			{ id: "none", label: "None" },
			{ id: "minimal", label: "Minimal" },
			{ id: "low", label: "Low" },
			{ id: "medium", label: "Medium" },
			{ id: "high", label: "High" },
			{ id: "xhigh", label: "xHigh" },
			{ id: "max", label: "Max" },
		],
		modelVariants: CURSOR_EFFORT_VARIANTS,
	},
];

/**
 * Optional launch modes that change how an agent starts. An unset mode always
 * delegates to the CLI default.
 */
export const AGENT_MODE_SUPPORT: readonly AgentModeSupport[] = [
	{
		presetId: "omp",
		modes: [{ id: "plan", label: "Plan first", args: ["--plan-yolo"] }],
	},
];

/**
 * Existing Superset profiles can use Pi's preset/icon with an overridden OMP
 * executable. Resolve capabilities from that executable so legacy Pi keeps its
 * own launch surface while `omp` and absolute OMP paths get OMP controls.
 */
export function resolveAgentLaunchPresetId(
	presetId: string,
	command: string,
): string {
	const [commandToken = ""] = command.trim().split(/\s+/);
	const commandParts = commandToken.split(/[\\/]/);
	const executable = (
		commandParts[commandParts.length - 1] ?? ""
	).toLowerCase();
	return executable === "omp" || executable === "omp.exe" ? "omp" : presetId;
}

export function getAgentModelSupport(
	presetId: string,
): AgentModelSupport | undefined {
	return AGENT_MODEL_SUPPORT.find((entry) => entry.presetId === presetId);
}

const AUTOMATIC_MODEL: CatalogModel = { id: "default", label: "Auto" };

function usesAgentDefaultModel(
	presetId: string | undefined,
	modelId: string | null | undefined,
): boolean {
	return (
		(!modelId || modelId === AUTOMATIC_MODEL.id) &&
		presetId !== undefined &&
		getAgentModelSupport(presetId)?.defaultModel === null
	);
}

export function agentModelOverrides(
	presetId: string | undefined,
	modelId: string | null | undefined,
	effortId: string | null | undefined,
): { modelId?: string; effortId?: string } {
	if (usesAgentDefaultModel(presetId, modelId)) return {};
	return {
		...(modelId ? { modelId } : {}),
		...(effortId ? { effortId } : {}),
	};
}

export function getAgentLaunchModelSupport(
	presetId: string,
): Pick<AgentModelSupport, "modelFlag" | "modelEnv"> | undefined {
	// Released clients send the harness as a model for saved Polygraph rows.
	if (presetId === "polygraph") return { modelFlag: "--agent" };
	return getAgentModelSupport(presetId);
}

export function getAgentEffortSupport(
	presetId: string,
): AgentEffortSupport | undefined {
	return AGENT_EFFORT_SUPPORT.find((entry) => entry.presetId === presetId);
}

export function getAgentModeSupport(
	presetId: string,
): AgentModeSupport | undefined {
	return AGENT_MODE_SUPPORT.find((entry) => entry.presetId === presetId);
}

/**
 * Efforts the given preset offers for `model` — the full curated list minus
 * any option the selected model rejects. An unset or unknown model keeps
 * the levels every model takes. Presets whose effort is a sibling
 * model id (`modelVariants`) offer only that model's ladder, and nothing when
 * the model is unset or has no ladder. `reported` (the levels the agent listed
 * for this model itself) replaces the bundled table when present.
 */
export function getAgentEfforts(
	presetId: string,
	model?: string,
	reported?: readonly CatalogEffort[],
): AgentEffortOption[] {
	const support = getAgentEffortSupport(presetId);
	if (!support) return [];
	if (reported?.length) return reported.map(({ id, label }) => ({ id, label }));
	const selected = getAgentModelSupport(presetId)?.models.some(
		(option) => option.id === model,
	)
		? model
		: undefined;
	if (support.requiresModel && !selected) return [];
	if (support.modelVariants) {
		const variants = selected ? support.modelVariants[selected] : undefined;
		if (!variants) return [];
		return support.efforts.filter((effort) => effort.id in variants);
	}
	return support.efforts.filter((effort) =>
		selected
			? !effort.models || effort.models.includes(selected)
			: !effort.models,
	);
}

/**
 * Argv tokens that select `effort` for the given preset, e.g.
 * `["--effort", "high"]` (codex: `["-c", "model_reasoning_effort=high"]`).
 * The effort is sent as written: the agent decides if the model takes it.
 * Presets without an effort flag (cursor-agent) return `[]`: their effort
 * rode the `--model` token from `buildAgentModelArgs`.
 */
export function buildAgentEffortArgs(
	presetId: string,
	effort: string | undefined,
	reported?: readonly CatalogEffort[],
): string[] {
	if (!effort || !isWellFormedOptionId(effort)) return [];
	const support = getAgentEffortSupport(presetId);
	if (!support?.effortFlag) return [];
	if (reported?.find((option) => option.id === effort)?.model) return [];
	return [support.effortFlag, `${support.effortValuePrefix ?? ""}${effort}`];
}

/**
 * Argv tokens that select a launch mode for the given preset. Unknown presets,
 * unset modes, and stale mode ids degrade to the CLI default.
 */
export function buildAgentModeArgs(
	presetId: string,
	mode: string | undefined,
): string[] {
	if (!mode) return [];
	const support = getAgentModeSupport(presetId);
	const option = support?.modes.find((candidate) => candidate.id === mode);
	return option ? [...option.args] : [];
}

export function isWellFormedOptionId(id: string): boolean {
	return /^[^\s\p{Cc}]{1,200}$/u.test(id);
}

export type AgentModelListing =
	| { via: "cli"; args: readonly string[] }
	| { via: "acp"; args: readonly string[] }
	| { via: "codex-app-server" };

/** Agents that list their own models, and how a host asks each one. */
export const AGENT_MODEL_LISTINGS = {
	codex: { via: "codex-app-server" },
	opencode: { via: "acp", args: ["acp"] },
	"cursor-agent": { via: "cli", args: ["--list-models"] },
	agy: { via: "cli", args: ["models"] },
	grok: { via: "acp", args: ["agent", "stdio"] },
} as const satisfies Record<string, AgentModelListing>;

type ListingPresetId = keyof typeof AGENT_MODEL_LISTINGS;

export type CliModelListingPresetId = {
	[K in ListingPresetId]: (typeof AGENT_MODEL_LISTINGS)[K] extends {
		via: "cli";
	}
		? K
		: never;
}[ListingPresetId];

export function getAgentModelListing(
	presetId: string,
): AgentModelListing | undefined {
	return Object.hasOwn(AGENT_MODEL_LISTINGS, presetId)
		? AGENT_MODEL_LISTINGS[presetId as ListingPresetId]
		: undefined;
}

/**
 * Argv tokens that select `model` for the given preset, e.g.
 * `["--model", "sonnet"]`. The id is sent as written, after any replacement
 * line: the agent decides if it exists. Returns `[]` for presets without a
 * model flag and for an unset model. When the preset's effort is a sibling
 * model id (cursor-agent), `effort` swaps that id in.
 */
export function buildAgentModelArgs(
	presetId: string,
	model: string | undefined,
	effort?: string,
	reported?: readonly CatalogEffort[],
): string[] {
	if (
		!model ||
		!isWellFormedOptionId(model) ||
		usesAgentDefaultModel(presetId, model)
	)
		return [];
	const support = getAgentLaunchModelSupport(presetId);
	if (!support?.modelFlag) return [];
	const { modelId } = resolveModel(presetId, model);
	const variant = !effort
		? undefined
		: reported?.length
			? reported.find((option) => option.id === effort)?.model
			: getAgentEffortSupport(presetId)?.modelVariants?.[modelId]?.[effort];
	return [support.modelFlag, variant ?? modelId];
}

/** Env vars that select `model` for agents that take it from the environment (Vibe). */
export function buildAgentModelEnv(
	presetId: string,
	model: string | undefined,
): Record<string, string> {
	if (!model || !isWellFormedOptionId(model)) return {};
	const support = getAgentLaunchModelSupport(presetId);
	if (!support?.modelEnv) return {};
	return { [support.modelEnv]: resolveModel(presetId, model).modelId };
}

/** Retired model id to the id that replaces it, per agent. Lines are never removed. */
export const MODEL_REPLACEMENTS: Readonly<
	Record<string, Readonly<Record<string, string>>>
> = {};

/**
 * The model id a launch sends for `requested`: the id unchanged, unless a
 * replacement line names its successor. The agent decides if the id exists.
 */
export function resolveModel(
	presetId: string,
	requested: string,
	replacements = MODEL_REPLACEMENTS,
): { modelId: string; replacedFrom?: string } {
	const lines = replacements[presetId] ?? {};
	const seen = new Set([requested]);
	let modelId = requested;
	for (let next = lines[modelId]; next && !seen.has(next); next = lines[next]) {
		seen.add(next);
		modelId = next;
	}
	return modelId === requested
		? { modelId }
		: { modelId, replacedFrom: requested };
}

export const DEFAULT_EFFORT_ID = "high";

export interface LaunchSelection {
	/** The models on offer; undefined when the agent takes no model. */
	models: CatalogModel[] | undefined;
	model: CatalogModel | null;
	efforts: CatalogEffort[];
	effort: CatalogEffort | null;
	/** The model the launch names. Null for an unsaved model the agent did not report: the host then decides. */
	launchModel: string | null;
	launchEffort: string | null;
}

/**
 * The model and effort a launch runs. A saved model is used as written. With
 * none saved: our default when the agent offers it, else the model the agent
 * says it runs, else the first one offered.
 */
export function resolveLaunchSelection({
	presetId,
	saved,
	catalog,
}: {
	presetId: string | null;
	saved: { model?: string | null; effort?: string | null };
	catalog?: Pick<AgentModelCatalog, "models" | "defaultModel"> &
		Partial<Pick<AgentModelCatalog, "availability">>;
}): LaunchSelection {
	if (!presetId)
		return {
			models: undefined,
			model: null,
			efforts: [],
			effort: null,
			launchModel: null,
			launchEffort: null,
		};
	const support = getAgentModelSupport(presetId);
	const offerAuto = support?.defaultModel === null;
	const defaultModel = offerAuto ? AUTOMATIC_MODEL.id : support?.defaultModel;
	const reported = catalog?.availability === "reported";
	const listed: CatalogModel[] | undefined =
		catalog && (catalog.models.length || (offerAuto && reported))
			? catalog.models
			: support?.models;
	const offered =
		offerAuto && listed
			? [
					AUTOMATIC_MODEL,
					...listed.filter((option) => option.id !== AUTOMATIC_MODEL.id),
				]
			: listed;
	const wanted = saved.model
		? resolveModel(presetId, saved.model).modelId
		: offered?.some((option) => option.id === defaultModel)
			? defaultModel
			: (catalog?.defaultModel?.id ?? offered?.[0]?.id);
	const model =
		offered?.find((option) => option.id === wanted) ??
		(wanted && offered
			? {
					id: wanted,
					label:
						support?.models.find((option) => option.id === wanted)?.label ??
						wanted,
				}
			: null);
	const models =
		model && offered && !offered.includes(model)
			? [...offered, model]
			: offered;
	const efforts: CatalogEffort[] = model?.efforts?.length
		? model.efforts
		: getAgentEfforts(presetId, model?.id);
	const effort =
		efforts.find((option) => option.id === saved.effort) ??
		efforts.find((option) => option.id === DEFAULT_EFFORT_ID) ??
		null;
	const named =
		!usesAgentDefaultModel(presetId, model?.id) &&
		(Boolean(saved.model) || reported);
	return {
		models,
		model,
		efforts,
		effort,
		launchModel: named ? (effort?.model ?? model?.id ?? null) : null,
		launchEffort: effort && !effort.model ? effort.id : null,
	};
}
