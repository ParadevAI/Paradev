import type { UsageHistory } from "../../hooks/useHostUsageHistory";

const DAYS = [
	"2026-11-28",
	"2026-11-29",
	"2026-11-30",
	"2026-12-01",
	"2026-12-02",
	"2026-12-03",
	"2026-12-04",
];

const CLAUDE_USD = [41.2, 12.5, 0, 63.8, 88.1, 54.3, 70.4];
const CODEX_USD = [8.1, 0, 0, 22.4, 31.7, 18.9, 25.6];

const EMPTY_TOTALS: UsageHistory["totals"] = {
	usd: 0,
	tokens: 0,
	uncachedInput: 0,
	cachedInput: 0,
	cacheWrite: 0,
	output: 0,
	reasoningOutput: 0,
	cacheSavingsUsd: 0,
	approximate: false,
};

export const TYPICAL_HISTORY: UsageHistory = {
	days: 7,
	buckets: DAYS.map((day, index) => {
		const claude = CLAUDE_USD[index] ?? 0;
		const codex = CODEX_USD[index] ?? 0;
		return {
			day,
			agents: {
				...(claude > 0 && {
					claude: { usd: claude, tokens: Math.round(claude * 410_000) },
				}),
				...(codex > 0 && {
					codex: { usd: codex, tokens: Math.round(codex * 520_000) },
				}),
			},
			usd: claude + codex,
			tokens: Math.round(claude * 410_000 + codex * 520_000),
		};
	}),
	models: [
		{
			agent: "claude",
			modelProvider: "anthropic",
			model: "claude-opus-5-5",
			usd: 248.6,
			tokens: 98_400_000,
			approximate: false,
		},
		{
			agent: "codex",
			modelProvider: "openai",
			model: "gpt-5.3-codex",
			usd: 106.7,
			tokens: 55_500_000,
			approximate: false,
		},
		{
			agent: "claude",
			modelProvider: "anthropic",
			model: "claude-sonnet-5-5",
			usd: 81.7,
			tokens: 32_000_000,
			approximate: true,
		},
	],
	projects: [
		{
			project: "paradev",
			kind: "project",
			group: null,
			usd: 214.3,
			tokens: 84_000_000,
		},
		{
			project: "billing-meter-fix",
			kind: "workspace",
			group: "paradev",
			usd: 131.9,
			tokens: 57_200_000,
		},
		{
			project: "docs-site",
			kind: "other",
			group: null,
			usd: 90.8,
			tokens: 44_700_000,
		},
	],
	projectDetails: {},
	modelDetails: {},
	totals: {
		usd: 437,
		tokens: 185_900_000,
		uncachedInput: 9_300_000,
		cachedInput: 161_200_000,
		cacheWrite: 7_800_000,
		output: 7_600_000,
		reasoningOutput: 1_900_000,
		cacheSavingsUsd: 1_310,
		approximate: true,
	},
	scannedFiles: 1_284,
	pricingTableUpdated: "2026-11-20",
};

export const EMPTY_HISTORY: UsageHistory = {
	...TYPICAL_HISTORY,
	buckets: DAYS.map((day) => ({ day, agents: {}, usd: 0, tokens: 0 })),
	models: [],
	projects: [],
	totals: EMPTY_TOTALS,
	scannedFiles: 0,
};

const LONG_MODEL =
	"us.anthropic.claude-opus-5-5-20261101-v1:0-with-a-very-long-bedrock-inference-profile-name";
const LONG_WORKSPACE =
	"kiet/feature/settings-usage-and-billing-stories-with-a-very-long-branch-name-for-review";

export const STRESS_HISTORY: UsageHistory = {
	...TYPICAL_HISTORY,
	buckets: TYPICAL_HISTORY.buckets.map((bucket) => ({
		day: bucket.day,
		agents: { claude: { usd: bucket.usd, tokens: bucket.tokens } },
		usd: bucket.usd,
		tokens: bucket.tokens,
	})),
	models: [
		{
			agent: "claude",
			modelProvider: "anthropic",
			model: LONG_MODEL,
			usd: 437,
			tokens: 185_900_000,
			approximate: false,
		},
		...Array.from({ length: 8 }, (_, index) => ({
			agent: "claude" as const,
			modelProvider: "anthropic" as const,
			model: `claude-haiku-5-${index}`,
			usd: 0,
			tokens: 0,
			approximate: false,
		})),
	],
	projects: [
		{
			project: LONG_WORKSPACE,
			kind: "project",
			group: null,
			usd: 437,
			tokens: 185_900_000,
		},
		...Array.from({ length: 9 }, (_, index) => ({
			project: `review-workspace-${index + 1}`,
			kind: "workspace" as const,
			group: "paradev",
			usd: 0,
			tokens: 0,
		})),
	],
	totals: { ...TYPICAL_HISTORY.totals, approximate: false },
};

export const STRESS_LONG_MODEL = LONG_MODEL;
export const STRESS_LONG_WORKSPACE = LONG_WORKSPACE;
