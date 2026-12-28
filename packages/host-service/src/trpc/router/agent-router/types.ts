import { z } from "zod";

const routerQuotaWindow = z.object({
	id: z.string(),
	label: z.string(),
	usedPercent: z.number(),
	resetsAt: z.string().nullable(),
});

export type RouterQuotaWindow = z.infer<typeof routerQuotaWindow>;

/** Only these display fields may be cached on the host. */
export const routerAccount = z.object({
	id: z.string(),
	agent: z.enum(["claude", "codex", "pdev", "agy"]),
	kind: z.enum(["subscription", "api_key"]),
	provider: z.string(),
	label: z.string().nullable(),
	email: z.string().nullable(),
	plan: z.string().nullable(),
	hint: z.string(),
	isDefault: z.boolean(),
	priority: z.number(),
	status: z.enum(["ok", "limit_reached", "expired", "revoked"]),
	statusDetail: z.string().nullable(),
	quota: z.array(routerQuotaWindow),
	quotaAt: z.string().nullable(),
	expiresAt: z.string().nullable(),
	lastUsedAt: z.string().nullable(),
	createdAt: z.string(),
});

export type RouterAccount = z.infer<typeof routerAccount>;
export type RouterAgent = RouterAccount["agent"];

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
