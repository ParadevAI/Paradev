import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { AccountAgent } from "../visibleQuotaAgents";

const ROUTER_ACCOUNT_KEY_PREFIX = "router:";

export function routerAccountId(account: UsageAccount): string | null {
	return account.accountKey.startsWith(ROUTER_ACCOUNT_KEY_PREFIX)
		? account.accountKey.slice(ROUTER_ACCOUNT_KEY_PREFIX.length)
		: null;
}

/** The host's rule for sending an agent through the router. */
export function isUsableRouterAccount({ status }: RouterAccount): boolean {
	return status !== "expired" && status !== "revoked";
}

/** The account new launches use: the router tries accounts in order, the default first. */
export function routedRouterAccount(
	agent: AccountAgent,
	routerAccounts: RouterAccount[],
	localDefault: boolean,
): RouterAccount | null {
	if (localDefault) return null;
	const usable = routerAccounts
		.filter(
			(account) => account.agent === agent && isUsableRouterAccount(account),
		)
		.sort((a, b) => a.priority - b.priority);
	return usable.find((account) => account.isDefault) ?? usable[0] ?? null;
}

/** One list with one default: the account launches actually use, a local login when none works or the person chose it. */
export function mergeRouterAccounts(
	agent: AccountAgent,
	routerAccounts: RouterAccount[],
	localAccounts: UsageAccount[],
	localDefault: boolean,
): UsageAccount[] {
	const own = routerAccounts.filter((account) => account.agent === agent);
	const routedId =
		routedRouterAccount(agent, routerAccounts, localDefault)?.id ?? null;
	const routed = own
		.sort((a, b) => a.priority - b.priority)
		.map((account): UsageAccount => {
			const fetchedAt = new Date(account.quotaAt ?? account.createdAt);
			return {
				agent,
				credentialKind: account.kind,
				accountKey: `${ROUTER_ACCOUNT_KEY_PREFIX}${account.id}`,
				sourceLabel: account.hint,
				label: account.label,
				email: account.email,
				plan: account.plan,
				status: !isUsableRouterAccount(account)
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
				isDefault: account.id === routedId,
				fetchedAt,
			};
		});
	return [
		...routed,
		...localAccounts.map((account) =>
			routedId ? { ...account, isDefault: false } : account,
		),
	];
}
