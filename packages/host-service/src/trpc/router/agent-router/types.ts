export type RouterAgent = "claude" | "codex" | "pdev" | "agy";

export interface RouterQuotaWindow {
	id: string;
	label: string;
	usedPercent: number;
	resetsAt: string | null;
}

/** An account as the router returns it. It never carries the secret. */
export interface RouterAccount {
	id: string;
	agent: RouterAgent;
	kind: "subscription" | "api_key";
	provider: string;
	label: string | null;
	email: string | null;
	plan: string | null;
	hint: string;
	isDefault: boolean;
	priority: number;
	status: "ok" | "limit_reached" | "expired" | "revoked";
	statusDetail: string | null;
	quota: RouterQuotaWindow[];
	quotaAt: string | null;
	expiresAt: string | null;
	lastUsedAt: string | null;
	createdAt: string;
}

export interface UsageTotals {
	requests: number;
	tokens: number;
	inputTokens: number;
	outputTokens: number;
	costUsd: number;
	errors: number;
}

export interface RouterUsage {
	days: number;
	linked: boolean;
	totals: UsageTotals;
	daily: (UsageTotals & { day: string })[];
	byAgent: (UsageTotals & { agent: string })[];
	byPaidBy: (UsageTotals & { paidBy: string })[];
	byModel: (UsageTotals & { model: string })[];
}

export interface RouterPdevWindow extends RouterQuotaWindow {
	spentUsd: number;
	limitUsd: number;
}

export interface RouterPdevUsage {
	linked: boolean;
	windows: RouterPdevWindow[];
	session: {
		id: string;
		model: string;
		contextUsed: number;
		contextSize: number | null;
		requests: number;
		costUsd: number;
	} | null;
}

export interface RouterMemberAccount extends RouterAccount {
	requests30d: number;
	tokens30d: number;
	order: number | null;
}

export interface RouterMember {
	userId: string;
	email: string | null;
	name: string | null;
	lastSeenAt: string | null;
	usage: {
		requests: number;
		tokens: number;
		costUsd: number;
		byPaidBy: Record<string, number>;
		byAgent: Partial<Record<RouterAgent, number>>;
	};
	agents: Record<RouterAgent, RouterMemberAccount[]>;
	attention: {
		kind: "signed_out" | "all_at_limit";
		agent: RouterAgent;
		message: string;
		until: string | null;
	}[];
}
