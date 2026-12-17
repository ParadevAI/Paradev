import { describe, expect, test } from "bun:test";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { getAccountUsageState } from "./getAccountUsageState";

const now = Date.now();
const account: UsageAccount = {
	agent: "claude",
	credentialKind: "subscription",
	selection: null,
	accountKey: "alice",
	email: "alice@example.com",
	plan: "max",
	status: "ok",
	statusDetail: null,
	sourceLabel: "default",
	windows: [
		{
			id: "five_hour",
			label: "Session",
			usedPercent: 25,
			resetsAt: new Date(now + 3600000),
		},
		{
			id: "seven_day_sonnet",
			label: "Sonnet",
			usedPercent: 99,
			resetsAt: new Date(now + 3600000),
		},
	],
	isDefault: true,
	creditsBalance: null,
	extraUsage: null,
	fetchedAt: new Date(now),
};
const input = {
	supported: true,
	identity: {
		agent: "claude" as const,
		selection: null,
		credentialKind: "subscription" as const,
		email: "alice@example.com",
	},
	accounts: [account],
	logins: [account],
	loading: false,
	failed: false,
	now,
};
describe("pane quota selection", () => {
	test("uses the bound account even when another login is the default", () => {
		const result = getAccountUsageState({
			...input,
			accounts: [
				{ ...account, selection: "/work", accountKey: "work" },
				{ ...account, isDefault: false },
			],
		});
		expect(result.account?.accountKey).toBe("alice");
		expect(result.state).toBe("ready");
	});
	test("a session on a profile that dedupe folded into another profile of its account reads that account", () => {
		const kept = {
			...account,
			selection: "/work",
			accountKey: "work",
			quotaIdentity: "alice-org",
		};
		const folded = {
			...account,
			quotaIdentity: "alice-org",
			isDefault: false,
			status: "unavailable" as const,
		};
		const result = getAccountUsageState({
			...input,
			accounts: [kept],
			logins: [kept, folded],
		});
		expect(result.account?.accountKey).toBe("work");
		expect(result.state).toBe("ready");
	});
	test("a session reads its own profile when dedupe kept an expired profile of the same account", () => {
		const kept = {
			...account,
			selection: "/work",
			accountKey: "work",
			quotaIdentity: "alice-org",
			status: "token_expired" as const,
		};
		const own = { ...account, quotaIdentity: "alice-org", isDefault: false };
		const result = getAccountUsageState({
			...input,
			accounts: [kept],
			logins: [kept, own],
		});
		expect(result.account?.accountKey).toBe("alice");
		expect(result.state).toBe("ready");
	});
	test("does not substitute the default for unknown or changed logins", () => {
		expect(getAccountUsageState({ ...input, identity: null }).state).toBe(
			"unverified",
		);
		expect(
			getAccountUsageState({
				...input,
				identity: { ...input.identity, email: "bob@example.com" },
			}).account,
		).toBeUndefined();
	});
	test("model-specific caps do not set the general usage severity", () => {
		expect(getAccountUsageState(input).tightest?.usedPercent).toBe(25);
	});
	test("reset, old observations and provider failures are stale", () => {
		expect(getAccountUsageState({ ...input, now: now + 3600001 }).state).toBe(
			"stale",
		);
		expect(getAccountUsageState({ ...input, now: now + 600001 }).state).toBe(
			"stale",
		);
		expect(getAccountUsageState({ ...input, failed: true }).state).toBe(
			"stale",
		);
	});
	test("API billing never receives a subscription meter", () => {
		const result = getAccountUsageState({
			...input,
			identity: { ...input.identity, credentialKind: "api_key" },
		});
		expect(result.state).toBe("api");
		expect(result.account).toBeUndefined();
	});
	test("a session on the router reads the router account, not the captured login", () => {
		const routed: UsageAccount = {
			...account,
			accountKey: "router:managed",
			email: "team@example.com",
			selection: null,
			windows: [{ ...account.windows[0], id: "seven_day", usedPercent: 81 }],
		};
		const onLocalLogin = getAccountUsageState({ ...input, routed });
		expect(onLocalLogin.account?.accountKey).toBe("router:managed");
		expect(onLocalLogin.tightest?.usedPercent).toBe(81);
		expect(onLocalLogin.state).toBe("ready");
		expect(
			getAccountUsageState({ ...input, identity: null, routed }).state,
		).toBe("ready");
		expect(
			getAccountUsageState({
				...input,
				identity: null,
				routed: { ...routed, credentialKind: "api_key", windows: [] },
			}).state,
		).toBe("api");
	});
	test("unsupported agents and missing quota are not zero usage", () => {
		expect(getAccountUsageState({ ...input, supported: false }).state).toBe(
			"unavailable",
		);
		expect(
			getAccountUsageState({ ...input, accounts: [], logins: [] }).state,
		).toBe("unavailable");
	});
});
