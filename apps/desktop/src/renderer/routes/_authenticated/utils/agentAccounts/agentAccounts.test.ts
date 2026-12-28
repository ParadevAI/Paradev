import { describe, expect, test } from "bun:test";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import {
	accountOrderEntry,
	agentAccountName,
	cloudRouterAccount,
	dedupeLocalAccounts,
	listAgentAccounts,
	loginToSelect,
	routerAccountId,
	sessionAgentAccount,
} from "./agentAccounts";

const mergeRouterAccounts = (
	agent: "claude" | "codex",
	routerAccounts: RouterAccount[],
	localAccounts: UsageAccount[],
	localDefault: boolean,
) => listAgentAccounts({ agent, routerAccounts, localAccounts, localDefault });

const router = (over: Partial<RouterAccount>): RouterAccount =>
	({
		id: "a",
		agent: "claude",
		kind: "subscription",
		provider: "anthropic",
		label: "Work",
		email: null,
		plan: "max",
		hint: "…e3w0",
		isDefault: false,
		priority: 1,
		status: "ok",
		statusDetail: null,
		quota: [],
		quotaAt: null,
		expiresAt: null,
		lastUsedAt: null,
		createdAt: "2026-12-01T00:00:00.000Z",
		...over,
	}) as RouterAccount;

const local = { accountKey: "/home/.claude", isDefault: true } as UsageAccount;

describe("listAgentAccounts", () => {
	test("puts router accounts first in try order and marks the account launches use", () => {
		const rows = mergeRouterAccounts(
			"claude",
			[
				router({ id: "b", priority: 2 }),
				router({ id: "a", priority: 1, isDefault: true, status: "expired" }),
				router({ id: "c", agent: "codex" }),
			],
			[local],
			false,
		);
		expect(rows.map((row) => routerAccountId(row))).toEqual(["a", "b", null]);
		expect(rows[0]?.status).toBe("signed_out");
		expect(rows.map((row) => row.isDefault)).toEqual([false, true, false]);
	});

	test("keeps local accounts as they are without router accounts", () => {
		expect(mergeRouterAccounts("claude", [], [local], false)).toEqual([local]);
	});

	test("the local login stays the default when the person chose it or no router account works", () => {
		const defaults = (status: RouterAccount["status"], localDefault: boolean) =>
			mergeRouterAccounts(
				"claude",
				[router({ isDefault: true, status })],
				[local],
				localDefault,
			).map((row) => row.isDefault);
		expect(defaults("ok", true)).toEqual([false, true]);
		expect(defaults("expired", false)).toEqual([false, true]);
		expect(defaults("ok", false)).toEqual([true, false]);
	});

	const weekly = (usedPercent: number) => ({
		id: "seven_day",
		label: "Weekly",
		usedPercent,
		resetsAt: null,
	});
	const login = (over: Partial<UsageAccount>): UsageAccount => ({
		agent: "claude",
		credentialKind: "subscription",
		accountKey: "/home/.claude-work",
		sourceLabel: "~/.claude-work",
		email: "kiet@work.example",
		plan: "max",
		status: "ok",
		statusDetail: null,
		windows: [{ ...weekly(18), id: "five_hour" }, weekly(63)],
		creditsBalance: null,
		extraUsage: null,
		selection: "/home/.claude-work",
		isDefault: true,
		fetchedAt: new Date("2026-12-13T00:00:00.000Z"),
		...over,
	});

	test("a host-only setup token stays selectable alongside a matching managed account", () => {
		const profile = login({ localSetupToken: true, isDefault: true });
		const rows = mergeRouterAccounts(
			"claude",
			[router({ email: profile.email, isDefault: true })],
			[profile],
			true,
		);
		expect(rows.map((row) => [routerAccountId(row), row.isDefault])).toEqual([
			["a", false],
			[null, true],
		]);
	});

	test("an account in both lists is one router row with the local login's reading", () => {
		const rows = mergeRouterAccounts(
			"claude",
			[
				router({
					id: "cloud",
					email: "Kiet@Work.example",
					plan: null,
					quota: [weekly(61)],
				}),
			],
			[login({})],
			false,
		);
		expect(rows).toHaveLength(1);
		expect(routerAccountId(rows[0] as UsageAccount)).toBe("cloud");
		expect(rows[0]).toMatchObject({
			plan: "max",
			isDefault: true,
			windows: login({}).windows,
			fetchedAt: login({}).fetchedAt,
		});
	});

	test("a merged row is the default when the person chose the local login", () => {
		const rows = mergeRouterAccounts(
			"claude",
			[router({ id: "cloud", email: "kiet@work.example" })],
			[login({})],
			true,
		);
		expect(rows.map((row) => row.isDefault)).toEqual([true]);
	});

	test("rows stay apart when the match is not certain", () => {
		const count = (account: RouterAccount, logins: UsageAccount[]) =>
			mergeRouterAccounts("claude", [account], logins, false).length;
		const cloud = router({ email: "kiet@work.example" });
		expect(count(router({ email: null }), [login({})])).toBe(2);
		expect(count(cloud, [login({ email: null })])).toBe(2);
		expect(count(cloud, [login({ status: "token_expired" })])).toBe(2);
		expect(count(router({ ...cloud, status: "expired" }), [login({})])).toBe(2);
		expect(
			count(cloud, [login({}), login({ accountKey: "/home/.claude-team" })]),
		).toBe(3);
		expect(count(router({ ...cloud, plan: "team" }), [login({})])).toBe(2);
	});

	test("one email with a personal plan and a workspace seat merges with the login on the router account's plan", () => {
		const team = login({
			accountKey: "/home/.claude-team",
			selection: "/home/.claude-team",
			plan: "team",
			isDefault: false,
		});
		const rows = mergeRouterAccounts(
			"claude",
			[router({ id: "cloud", email: "kiet@work.example", plan: "team" })],
			[login({}), team],
			false,
		);
		expect(rows).toHaveLength(2);
		expect(rows[0]?.login).toBe(team);
	});

	test("a merged row selects its login only while the agent runs on local logins", () => {
		const [merged, routerOnly] = mergeRouterAccounts(
			"claude",
			[
				router({ id: "cloud", email: "kiet@work.example" }),
				router({ id: "spare", priority: 2 }),
			],
			[login({})],
			false,
		);
		const own = login({ accountKey: "/home/.claude-own" });
		expect(merged && loginToSelect(merged, true)?.selection).toBe(
			"/home/.claude-work",
		);
		expect(merged && loginToSelect(merged, false)).toBeNull();
		expect(routerOnly && loginToSelect(routerOnly, true)).toBeNull();
		expect(loginToSelect(own, false)).toBe(own);
	});
});

function account(
	accountKey: string,
	overrides: Partial<UsageAccount> = {},
): UsageAccount {
	return {
		agent: "claude",
		credentialKind: "subscription",
		accountKey,
		quotaIdentity: "user-org",
		sourceLabel: accountKey,
		email: "same@example.com",
		plan: null,
		status: "ok",
		statusDetail: null,
		windows: [],
		creditsBalance: null,
		extraUsage: null,
		selection: accountKey,
		isDefault: false,
		fetchedAt: new Date(0),
		...overrides,
	};
}
test("repeated sign-ins count once and preserve the selected default", () => {
	const first = account("first");
	const selected = account("selected", { isDefault: true });
	expect(dedupeLocalAccounts([first, selected, account("third")])).toEqual([
		selected,
	]);
	expect(dedupeLocalAccounts([selected, first])).toEqual([selected]);
});
test("prefer readable quota without replacing the selected default", () => {
	const expired = account("expired", { status: "token_expired" });
	const live = account("live");
	expect(dedupeLocalAccounts([expired, live])).toEqual([live]);
	const selected = { ...expired, isDefault: true };
	expect(dedupeLocalAccounts([selected, live])).toEqual([selected]);
});
test("keep separate organizations, unknown identities, API profiles and signed-out profiles", () => {
	const accounts = [
		account("a"),
		account("b", { quotaIdentity: "user-other-org" }),
		account("c", { quotaIdentity: undefined }),
		account("d", { quotaIdentity: undefined }),
		account("api", { credentialKind: "api_key" }),
		account("signed-out", { status: "signed_out" }),
		account("codex", { agent: "codex" }),
	];
	expect(dedupeLocalAccounts(accounts)).toEqual(accounts);
});

test("readable quota wins when both duplicates are default", () => {
	const live = account("live", { isDefault: true });
	const expired = account("expired", {
		isDefault: true,
		status: "token_expired",
	});
	expect(dedupeLocalAccounts([live, expired])).toEqual([live]);
	expect(dedupeLocalAccounts([expired, live])).toEqual([live]);
});

describe("the account launches use", () => {
	test("a cloud workspace uses the default router account in try order, whatever the local choice", () => {
		const accounts = [
			router({ id: "late", priority: 3 }),
			router({ id: "first", priority: 1 }),
			router({ id: "gone", priority: 0, isDefault: true, status: "revoked" }),
		];
		expect(cloudRouterAccount("claude", accounts)?.id).toBe("first");
		expect(cloudRouterAccount("codex", accounts)).toBeNull();
	});
});

describe("agentAccountName", () => {
	test("the email, else the typed name, and never the credential hint", () => {
		const named = router({ label: "personal", hint: "…QAAA" });
		const unnamed = router({ label: null, hint: "…QAAA" });
		expect(agentAccountName({ ...named, email: "kiet@work.example" })).toBe(
			"kiet@work.example",
		);
		expect(agentAccountName(named)).toBe("personal");
		expect(agentAccountName(unnamed)).toBeNull();
	});
});

describe("sessionAgentAccount", () => {
	const local = account("/home/.claude-work", {
		email: "kiet@work.example",
	});
	const routerRow = account("router:cloud", {
		email: "Kiet@Work.example",
		selection: null,
	});
	const session = {
		agent: "claude",
		selection: "/home/.claude-work",
		credentialKind: "subscription" as const,
		email: "kiet@work.example",
	};

	test("a session is on its own local login when a router row has the same email", () => {
		const systemLogin = { ...local, accountKey: "system", selection: null };
		const onSystemLogin = { ...session, selection: null };
		expect(
			sessionAgentAccount([routerRow, systemLogin, local], onSystemLogin),
		).toBe(systemLogin);
		expect(
			sessionAgentAccount(
				[account("router:other", { email: "kiet@home.example" }), local],
				onSystemLogin,
			),
		).toBeUndefined();
	});

	test("a session whose login is part of a router row is on that row", () => {
		expect(sessionAgentAccount([routerRow], session)).toBe(routerRow);
	});

	test("a session is on the router row its login merged into, not an earlier one with the same email", () => {
		const rows = listAgentAccounts({
			agent: "claude",
			routerAccounts: [
				router({
					id: "old",
					email: "kiet@work.example",
					status: "expired",
					priority: 1,
				}),
				router({ id: "cloud", email: "kiet@work.example", priority: 2 }),
			],
			localAccounts: [local],
			localDefault: false,
		});
		expect(
			routerAccountId(sessionAgentAccount(rows, session) as UsageAccount),
		).toBe("cloud");
	});
});

describe("the person's account order", () => {
	test("two managed accounts cannot claim the same local login and position", () => {
		const login = account("work");
		const options = {
			agent: "claude" as const,
			routerAccounts: [
				router({ id: "a", email: login.email, plan: "max" }),
				router({ id: "c", priority: 2 }),
				router({ id: "b", email: login.email, plan: "team", priority: 3 }),
			],
			localAccounts: [login],
			localDefault: false,
		};
		const order = listAgentAccounts(options).flatMap(accountOrderEntry);
		expect(
			listAgentAccounts({ ...options, order }).map((row) => row.accountKey),
		).toEqual(["router:a", "router:c", "router:b", "work"]);
	});

	test("a merged account keeps its place when only its local login is available", () => {
		const login = account("work", { selection: null });
		const other = account("personal", { email: "other@example.com" });
		const managed = router({ email: login.email });
		const options = {
			agent: "claude" as const,
			localAccounts: [other, login],
			localDefault: false,
		};
		const order = listAgentAccounts({
			...options,
			routerAccounts: [managed],
		}).flatMap(accountOrderEntry);
		expect(order).toEqual([
			{ agent: "claude", key: "router:a", localKey: "local:" },
			{ agent: "claude", key: "local:personal" },
		]);
		expect(
			listAgentAccounts({ ...options, routerAccounts: [], order }),
		).toEqual([login, other]);
	});

	test("a local login keeps its place when it merges with a router account", () => {
		const login = account("work");
		const other = account("personal", { email: "other@example.com" });
		const rows = listAgentAccounts({
			agent: "claude",
			localAccounts: [other, login],
			routerAccounts: [router({ email: login.email })],
			localDefault: true,
			order: [login, other].flatMap(accountOrderEntry),
		});
		expect(rows.map((row) => row.accountKey)).toEqual(["router:a", "personal"]);
	});

	test("before the person orders an agent, the account launches use comes first", () => {
		const rows = (localDefault: boolean) =>
			listAgentAccounts({
				agent: "claude",
				routerAccounts: [router({ id: "a" })],
				localAccounts: [
					account("system", { selection: null }),
					account("profile", {
						selection: "/home/a/.claude-2",
						quotaIdentity: "other",
						isDefault: true,
					}),
				],
				localDefault,
				order: [{ agent: "codex", key: "local:" }],
			}).map((row) => routerAccountId(row) ?? row.selection);

		expect(rows(true)).toEqual(["/home/a/.claude-2", "a", null]);
		expect(rows(false)).toEqual(["a", null, "/home/a/.claude-2"]);
	});

	test("rows follow the saved order, and an account it does not name comes after", () => {
		const rows = listAgentAccounts({
			agent: "claude",
			routerAccounts: [router({ id: "a" }), router({ id: "b", priority: 2 })],
			localAccounts: [
				account("profile", { selection: "/home/a/.claude-2" }),
				account("system", { selection: null, quotaIdentity: "other" }),
			],
			localDefault: false,
			order: [
				{ agent: "codex", key: "router:a" },
				{ agent: "claude", key: "local:/home/a/.claude-2" },
				{ agent: "claude", key: "router:b" },
			],
		});
		expect(rows.map((row) => row.accountKey)).toEqual([
			"profile",
			"router:b",
			"router:a",
			"system",
		]);
	});
});
