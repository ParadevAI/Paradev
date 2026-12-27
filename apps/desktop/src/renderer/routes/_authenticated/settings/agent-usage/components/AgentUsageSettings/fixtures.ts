import type { RouterMember } from "renderer/hooks/host-service/useHostAgentRouter";

type MemberAccount = RouterMember["agents"]["claude"][number];

function account(overrides: Partial<MemberAccount>): MemberAccount {
	return {
		id: "acct_claude_work",
		agent: "claude",
		kind: "subscription",
		provider: "anthropic",
		label: null,
		email: "maya@northwind.dev",
		plan: "Max",
		hint: "sk-…4f2a",
		isDefault: true,
		priority: 0,
		status: "ok",
		statusDetail: null,
		quota: [
			{ id: "five_hour", label: "5-hour", usedPercent: 42, resetsAt: null },
			{ id: "seven_day", label: "Weekly", usedPercent: 86, resetsAt: null },
		],
		quotaAt: "2026-12-04T19:55:00.000Z",
		expiresAt: null,
		lastUsedAt: "2026-12-04T19:40:00.000Z",
		createdAt: "2026-09-01T10:00:00.000Z",
		requests30d: 3_412,
		tokens30d: 98_400_000,
		order: 1,
		...overrides,
	};
}

function member(overrides: Partial<RouterMember>): RouterMember {
	return {
		userId: "user_maya",
		email: "maya@northwind.dev",
		name: "Maya Chen",
		lastSeenAt: "2026-12-04T19:40:00.000Z",
		usage: {
			requests: 4_120,
			tokens: 131_000_000,
			costUsd: 312.4,
			byPaidBy: { subscription: 3_412, byok: 508, router: 200 },
			byAgent: { claude: 3_412, codex: 508, pdev: 200 },
		},
		agents: { claude: [account({})], codex: [], pdev: [], agy: [] },
		attention: [],
		...overrides,
	};
}

export const MAYA = member({});

export const JONAS = member({
	userId: "user_jonas",
	email: "jonas@northwind.dev",
	name: "Jonas Berg",
	usage: {
		requests: 1_960,
		tokens: 52_000_000,
		costUsd: 141.75,
		byPaidBy: { personal_key: 860, byok: 1_100 },
		byAgent: { codex: 1_960 },
	},
	agents: {
		claude: [],
		codex: [
			account({
				id: "acct_codex_jonas",
				agent: "codex",
				provider: "openai",
				email: "jonas@northwind.dev",
				plan: "Pro",
				status: "limit_reached",
				statusDetail: "Weekly limit resets Dec 7.",
				quota: [
					{
						id: "seven_day",
						label: "Weekly",
						usedPercent: 100,
						resetsAt: null,
					},
				],
				requests30d: 860,
			}),
		],
		pdev: [],
		agy: [],
	},
	attention: [
		{
			kind: "all_at_limit",
			agent: "codex",
			message: "Every Codex account is at its limit.",
			until: "2026-12-07T00:00:00.000Z",
		},
	],
});

export const PRIYA = member({
	userId: "user_priya",
	email: "priya@northwind.dev",
	name: null,
	usage: {
		requests: 0,
		tokens: 0,
		costUsd: 0,
		byPaidBy: {},
		byAgent: {},
	},
	agents: {
		claude: [
			account({
				id: "acct_claude_priya",
				email: "priya@northwind.dev",
				status: "expired",
				statusDetail: "Sign in again to keep using this account.",
				quota: [
					{ id: "seven_day", label: "Weekly", usedPercent: 0, resetsAt: null },
				],
				requests30d: 0,
				order: null,
			}),
		],
		codex: [],
		pdev: [],
		agy: [],
	},
	attention: [
		{
			kind: "signed_out",
			agent: "claude",
			message: "Claude Code is signed out.",
			until: null,
		},
	],
});

export const LONG_NAME = "Alexandria Konstantinopoulou-Vanderberg-Montgomery";
export const LONG_EMAIL =
	"alexandria.konstantinopoulou-vanderberg@engineering.northwind-holdings.example.com";

export const LONG_MEMBER = member({
	userId: "user_alexandria",
	name: LONG_NAME,
	email: LONG_EMAIL,
	usage: {
		requests: 1_284_000,
		tokens: 9_800_000_000,
		costUsd: 48_210.5,
		byPaidBy: { subscription: 1_000_000, byok: 284_000 },
		byAgent: { claude: 900_000, codex: 300_000, pdev: 84_000 },
	},
	agents: {
		claude: [
			account({
				id: "acct_long_1",
				label:
					"Engineering shared Claude Max subscription for the platform team",
				email: LONG_EMAIL,
				status: "limit_reached",
				quota: [
					{
						id: "five_hour",
						label: "5-hour",
						usedPercent: 100,
						resetsAt: null,
					},
					{
						id: "seven_day",
						label: "Weekly",
						usedPercent: 100,
						resetsAt: null,
					},
					{
						id: "seven_day_opus",
						label: "Weekly · Opus",
						usedPercent: 0,
						resetsAt: null,
					},
				],
				requests30d: 900_000,
			}),
		],
		codex: [
			account({
				id: "acct_long_2",
				agent: "codex",
				provider: "openai",
				kind: "api_key",
				email: null,
				plan: null,
				quota: [],
				requests30d: 300_000,
			}),
		],
		pdev: [],
		agy: [],
	},
	attention: [
		{
			kind: "signed_out",
			agent: "codex",
			message: "Codex is signed out.",
			until: null,
		},
		{
			kind: "all_at_limit",
			agent: "claude",
			message: "Every Claude Code account is at its limit.",
			until: null,
		},
	],
});

export const MANY_MEMBERS: RouterMember[] = Array.from(
	{ length: 24 },
	(_, index) =>
		member({
			userId: `user_${index}`,
			name: `Teammate ${index + 1}`,
			email: `teammate${index + 1}@northwind.dev`,
		}),
);
