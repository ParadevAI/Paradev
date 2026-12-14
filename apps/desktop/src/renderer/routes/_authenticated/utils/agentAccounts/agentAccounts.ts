import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { AccountAgent } from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";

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
	agent: string,
	routerAccounts: readonly RouterAccount[],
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

/** The account a cloud workspace runs the agent on. A cloud workspace has no local login. */
export function cloudRouterAccount(
	agent: string,
	routerAccounts: readonly RouterAccount[],
): RouterAccount | null {
	return routedRouterAccount(agent, routerAccounts, false);
}

/** The email, or the name the person typed and the credential hint when the email is not known. */
export function agentAccountName(account: {
	email: string | null;
	label?: string | null;
	sourceLabel?: string;
	hint?: string;
}): string | null {
	return (
		account.email ??
		([account.label, account.sourceLabel ?? account.hint]
			.filter(Boolean)
			.join(" · ") ||
			null)
	);
}

/** One row per local account: repeated sign-ins of one account count once. */
export function dedupeLocalAccounts(accounts: UsageAccount[]): UsageAccount[] {
	const unique = new Map<string, UsageAccount>();
	for (const account of accounts) {
		const key = JSON.stringify([
			account.agent,
			account.credentialKind,
			account.credentialKind === "subscription" &&
			account.status !== "signed_out"
				? (account.quotaIdentity ?? account.accountKey)
				: account.accountKey,
		]);
		const previous = unique.get(key);
		if (
			!previous ||
			(account.isDefault === previous.isDefault
				? account.status === "ok" && previous.status !== "ok"
				: account.isDefault)
		) {
			unique.set(key, account);
		}
	}
	return [...unique.values()];
}

/** The readable local login of the same account. Null when the email is unknown or more than one login has it. */
function sameAccountLogin(
	account: RouterAccount,
	localAccounts: UsageAccount[],
): UsageAccount | null {
	const email = account.email?.toLowerCase();
	if (!email || account.kind !== "subscription") return null;
	if (!isUsableRouterAccount(account)) return null;
	const logins = localAccounts.filter(
		(local) =>
			local.credentialKind === "subscription" &&
			local.email?.toLowerCase() === email,
	);
	const [login] = logins;
	return logins.length === 1 && login?.status === "ok" ? login : null;
}

/**
 * The accounts of one agent, with one default: the account launches use, a local login when none works or the person chose it.
 * An account that is in both lists is one row: the router account, with the local login's reading.
 */
export function listAgentAccounts({
	agent,
	routerAccounts,
	localAccounts,
	localDefault,
}: {
	agent: AccountAgent;
	routerAccounts: readonly RouterAccount[];
	/** Local accounts of this agent, deduped. */
	localAccounts: UsageAccount[];
	localDefault: boolean;
}): UsageAccount[] {
	const routedId =
		routedRouterAccount(agent, routerAccounts, localDefault)?.id ?? null;
	const merged = new Set<UsageAccount>();
	const routed = routerAccounts
		.filter((account) => account.agent === agent)
		.sort((a, b) => a.priority - b.priority)
		.map((account): UsageAccount => {
			const row: UsageAccount = {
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
				fetchedAt: new Date(account.quotaAt ?? account.createdAt),
			};
			const login = sameAccountLogin(account, localAccounts);
			if (!login) return row;
			merged.add(login);
			return {
				...row,
				plan: row.plan ?? login.plan,
				status: "ok",
				windows: login.windows,
				creditsBalance: login.creditsBalance,
				extraUsage: login.extraUsage,
				isDefault: row.isDefault || (!routedId && login.isDefault),
				fetchedAt: login.fetchedAt,
			};
		});
	return [
		...routed,
		...localAccounts
			.filter((account) => !merged.has(account))
			.map((account) =>
				routedId ? { ...account, isDefault: false } : account,
			),
	];
}

export interface SessionLogin {
	agent: string;
	selection: string | null;
	credentialKind: "subscription" | "api_key";
	email?: string;
}

/** The row for the login the host recorded for a session. Its local login, or the router row that login is part of. */
export function sessionAgentAccount(
	accounts: readonly UsageAccount[],
	login: SessionLogin | null | undefined,
): UsageAccount | undefined {
	if (!login) return undefined;
	const email = login.email?.toLowerCase();
	const candidates = accounts.filter(
		(account) =>
			account.agent === login.agent &&
			account.credentialKind === login.credentialKind &&
			(login.credentialKind === "api_key" ||
				!email ||
				account.email?.toLowerCase() === email),
	);
	return (
		candidates.find(
			(account) =>
				routerAccountId(account) === null &&
				account.selection === login.selection,
		) ??
		(email && login.credentialKind === "subscription"
			? candidates.find((account) => routerAccountId(account) !== null)
			: undefined)
	);
}
