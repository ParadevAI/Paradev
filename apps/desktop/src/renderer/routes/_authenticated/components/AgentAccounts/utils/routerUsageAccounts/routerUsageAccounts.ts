import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { ManagedAgent } from "../visibleQuotaAgents";

export const ROUTER_ACCOUNT_KEY_PREFIX = "router:";

export function routerAccountId(account: UsageAccount): string | null {
	return account.accountKey.startsWith(ROUTER_ACCOUNT_KEY_PREFIX)
		? account.accountKey.slice(ROUTER_ACCOUNT_KEY_PREFIX.length)
		: null;
}

/**
 * Router accounts as rows of the accounts table, first in try order. While
 * the router has an account for the agent, it decides which account runs, so
 * the local default no longer applies.
 */
export function mergeRouterAccounts(
	agent: ManagedAgent,
	routerAccounts: RouterAccount[],
	localAccounts: UsageAccount[],
): UsageAccount[] {
	const routed = routerAccounts
		.filter((account) => account.agent === agent)
		.sort((a, b) => a.priority - b.priority)
		.map((account): UsageAccount => {
			const fetchedAt = new Date(account.quotaAt ?? account.createdAt);
			return {
				agent,
				credentialKind: account.kind,
				accountKey: `${ROUTER_ACCOUNT_KEY_PREFIX}${account.id}`,
				sourceLabel: account.hint,
				credentialSource: "token",
				label: account.label,
				email: account.email,
				plan: account.plan,
				status:
					account.status === "expired" || account.status === "revoked"
						? "signed_out"
						: account.quota.length > 0 || account.kind === "api_key"
							? "ok"
							: "unavailable",
				statusDetail: account.statusDetail,
				windows: account.quota.map((window) => ({
					...window,
					resetsAt: window.resetsAt ? new Date(window.resetsAt) : null,
				})),
				creditsBalance: null,
				extraUsage: null,
				selection: null,
				isDefault: account.isDefault,
				fetchedAt,
			};
		});
	if (routed.length === 0) return localAccounts;
	return [
		...routed,
		...localAccounts.map((account) => ({ ...account, isDefault: false })),
	];
}
