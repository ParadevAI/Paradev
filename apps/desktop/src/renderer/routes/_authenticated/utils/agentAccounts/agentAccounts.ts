import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { AccountAgent } from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";

const ROUTER_ACCOUNT_KEY_PREFIX = "router:";

/** A row of an agent's account list. A router account that is also a local login carries that login. */
export type AgentAccount = UsageAccount & { login?: UsageAccount };

export function routerAccountId(account: UsageAccount): string | null {
	return account.accountKey.startsWith(ROUTER_ACCOUNT_KEY_PREFIX)
		? account.accountKey.slice(ROUTER_ACCOUNT_KEY_PREFIX.length)
		: null;
}

/** The key the host keeps for a row in the person's account order. */
export function accountOrderKey(account: UsageAccount): string {
	return routerAccountId(account) === null
		? `local:${account.selection ?? ""}`
		: account.accountKey;
}

export interface AccountOrderEntry {
	agent: AccountAgent;
	key: string;
	localKey?: string;
}

/** Empty for an agent whose accounts are not ordered. */
export function accountOrderEntry(account: AgentAccount): AccountOrderEntry[] {
	const { agent } = account;
	if (agent !== "claude" && agent !== "codex" && agent !== "agy") return [];
	const key = accountOrderKey(account);
	return account.login
		? [{ agent, key, localKey: accountOrderKey(account.login) }]
		: [{ agent, key }];
}

/** Rows in the person's order. A row the order does not name keeps its place after the named ones. */
export function inAccountOrder<T extends UsageAccount>(
	rows: readonly T[],
	order: readonly AccountOrderEntry[],
): T[] {
	const position = (row: AgentAccount) => {
		const key = accountOrderKey(row);
		const localKey = row.login && accountOrderKey(row.login);
		const index = order.findIndex(
			(entry) =>
				entry.agent === row.agent &&
				(entry.key === key || entry.key === localKey || entry.localKey === key),
		);
		return index === -1 ? order.length : index;
	};
	return rows
		.map((row) => ({ row, rank: position(row) }))
		.sort((a, b) => a.rank - b.rank)
		.map(({ row }) => row);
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

/** The row of the router account the agent runs on, when the agent runs through the router. */
export function routedAgentAccount(
	agent: string,
	accounts: readonly AgentAccount[],
	router:
		| {
				accounts: readonly RouterAccount[];
				localDefaultAgents?: readonly string[];
		  }
		| undefined,
): AgentAccount | undefined {
	const id = routedRouterAccount(
		agent,
		router?.accounts ?? [],
		router?.localDefaultAgents?.includes(agent) ?? false,
	)?.id;
	return id === undefined
		? undefined
		: accounts.find((account) => routerAccountId(account) === id);
}

/** The account a cloud workspace runs the agent on. A cloud workspace has no local login. */
export function cloudRouterAccount(
	agent: string,
	routerAccounts: readonly RouterAccount[],
): RouterAccount | null {
	return routedRouterAccount(agent, routerAccounts, false);
}

/** The email, else the name the person typed. Null when neither is known: the caller shows the agent's name. */
export function agentAccountName(account: {
	email: string | null;
	label?: string | null;
}): string | null {
	return account.email ?? (account.label || null);
}

/** One row per local account: repeated sign-ins of one account count once. */
export function dedupeLocalAccounts(accounts: UsageAccount[]): UsageAccount[] {
	const unique = new Map<string, UsageAccount>();
	for (const account of accounts) {
		const key = JSON.stringify([
			account.agent,
			account.credentialKind,
			!account.localSetupToken &&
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

/**
 * The readable local login of the same account. Null when the email is unknown, the plans differ, or more than one
 * login matches: one email can hold a personal plan and a workspace seat.
 */
function sameAccountLogin(
	account: RouterAccount,
	localAccounts: UsageAccount[],
): UsageAccount | null {
	const email = account.email?.toLowerCase();
	if (!email || account.kind !== "subscription") return null;
	if (!isUsableRouterAccount(account)) return null;
	const plan = account.plan?.toLowerCase();
	const logins = localAccounts.filter(
		(local) =>
			!local.localSetupToken &&
			local.credentialKind === "subscription" &&
			local.email?.toLowerCase() === email &&
			(!plan || !local.plan || local.plan.toLowerCase() === plan),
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
	order,
}: {
	agent: AccountAgent;
	routerAccounts: readonly RouterAccount[];
	/** Local accounts of this agent, deduped. */
	localAccounts: UsageAccount[];
	localDefault: boolean;
	/** The saved order. Until it names this agent, the account launches use comes first. */
	order?: readonly AccountOrderEntry[];
}): AgentAccount[] {
	const routedId =
		routedRouterAccount(agent, routerAccounts, localDefault)?.id ?? null;
	const matches = routerAccounts
		.filter((account) => account.agent === agent)
		.sort((a, b) => a.priority - b.priority)
		.map((account) => ({
			account,
			login: sameAccountLogin(account, localAccounts),
		}));
	const merged = new Set<UsageAccount>();
	const routed = matches.map(({ account, login }): AgentAccount => {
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
		if (
			!login ||
			matches.some(
				(other) => other.account !== account && other.login === login,
			)
		)
			return row;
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
			login,
		};
	});
	const rows = [
		...routed,
		...localAccounts
			.filter((account) => !merged.has(account))
			.map((account) =>
				routedId ? { ...account, isDefault: false } : account,
			),
	];
	if (!order) return rows;
	if (order.some((entry) => entry.agent === agent))
		return inAccountOrder(rows, order);
	return [
		...rows.filter((account) => account.isDefault),
		...rows.filter((account) => !account.isDefault),
	];
}

/** The local login a pick of this row selects. A merged row keeps the launch path: its login while the agent runs on local logins. */
export function loginToSelect(
	account: AgentAccount,
	localDefault: boolean,
): UsageAccount | null {
	if (routerAccountId(account) === null) return account;
	return localDefault ? (account.login ?? null) : null;
}

export interface SessionLogin {
	agent: string;
	selection: string | null;
	credentialKind: "subscription" | "api_key";
	email?: string;
}

/**
 * The row for the login the host recorded for a session: the row of that login, the row of the login dedupe kept for the
 * same account, or a router row with its email. `logins` are the local logins before dedupe.
 */
export function sessionAgentAccount(
	accounts: readonly AgentAccount[],
	login: SessionLogin | null | undefined,
	logins: readonly UsageAccount[] = [],
): AgentAccount | undefined {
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
	const loginOf = (account: AgentAccount) =>
		routerAccountId(account) === null ? account : account.login;
	const quotaIdentity = logins.find(
		(account) =>
			account.agent === login.agent &&
			account.credentialKind === login.credentialKind &&
			account.selection === login.selection,
	)?.quotaIdentity;
	return (
		candidates.find(
			(account) => loginOf(account)?.selection === login.selection,
		) ??
		(quotaIdentity
			? candidates.find(
					(account) => loginOf(account)?.quotaIdentity === quotaIdentity,
				)
			: undefined) ??
		(email && login.credentialKind === "subscription"
			? candidates.find((account) => routerAccountId(account) !== null)
			: undefined)
	);
}
