import { describe, expect, it } from "bun:test";
import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { railUsageAccounts } from "renderer/routes/_authenticated/utils/railUsageAccounts";
import { selectRailUsage } from "./selectRailUsage";

function quotaWindow(id: string, usedPercent: number): UsageQuotaWindow {
	return { id, label: id, usedPercent, resetsAt: null };
}

function account(overrides: Partial<UsageAccount>): UsageAccount {
	return {
		agent: "claude",
		credentialKind: "subscription",
		accountKey: "default",
		sourceLabel: "~/.claude",
		email: null,
		plan: null,
		status: "ok",
		statusDetail: null,
		windows: [quotaWindow("five_hour", 10), quotaWindow("seven_day", 40)],
		creditsBalance: null,
		extraUsage: null,
		selection: null,
		isDefault: true,
		fetchedAt: new Date(0),
		...overrides,
	};
}

describe("selectRailUsage", () => {
	it("picks the default readable subscription login per provider", () => {
		const entries = selectRailUsage([
			account({ accountKey: "other", isDefault: false }),
			account({ accountKey: "main" }),
			account({ agent: "codex", accountKey: "api", credentialKind: "api_key" }),
			account({
				agent: "codex",
				accountKey: "expired",
				status: "token_expired",
			}),
		]);
		expect(entries.map((entry) => entry.account.accountKey)).toEqual(["main"]);
		expect(entries[0]?.others.map((other) => other.account.accountKey)).toEqual(
			["other"],
		);
	});

	it("drops model-scoped windows and uses Google's quota for the Antigravity rings", () => {
		const [claude, agy] = selectRailUsage([
			account({
				windows: [
					quotaWindow("five_hour", 10),
					quotaWindow("seven_day", 40),
					quotaWindow("seven_day_sonnet", 99),
					quotaWindow("weekly_scoped:Fable", 99),
				],
			}),
			account({
				agent: "agy",
				windows: [
					quotaWindow("gemini-5h", 5),
					quotaWindow("gemini-weekly", 60),
					quotaWindow("3p-5h", 80),
					quotaWindow("3p-weekly", 20),
				],
			}),
		]);
		expect(claude?.rings.map((ring) => ring.id)).toEqual([
			"five_hour",
			"seven_day",
		]);
		expect(agy?.rings.map((ring) => ring.id)).toEqual([
			"gemini-5h",
			"gemini-weekly",
		]);
	});

	it("defaults to the first two readable providers, skipping unavailable logins", () => {
		const entries = selectRailUsage(
			[
				account({ status: "signed_out" }),
				account({ agent: "opencode" }),
				account({ agent: "agy", windows: [quotaWindow("gemini-5h", 5)] }),
				account({ agent: "codex" }),
			],
			null,
			{ hiddenProviders: [], selectedAccounts: {} },
		);
		expect(entries.map((entry) => entry.account.agent)).toEqual([
			"codex",
			"agy",
		]);
	});

	it("keeps a newly pinned linked account if the local login goes away", () => {
		const linked = account({ accountKey: "router:work" });
		const merged = { ...linked, login: account({ quotaIdentity: "team" }) };
		const ids = railUsageAccounts([merged], "claude").map(({ id }) => id);
		expect(
			selectRailUsage([linked], null, {
				selectedAccounts: { claude: ids },
			}),
		).toHaveLength(1);
	});

	it("keeps all readable providers when the user selects all", () => {
		const entries = selectRailUsage(
			[
				account({ agent: "grok", windows: [quotaWindow("weekly", 5)] }),
				account({ agent: "agy", windows: [quotaWindow("gemini-weekly", 0)] }),
				account({ agent: "codex", windows: [quotaWindow("primary", 5)] }),
				account({}),
			],
			null,
			{ customized: true },
		);
		expect(entries.map((entry) => entry.account.agent)).toEqual([
			"claude",
			"codex",
			"grok",
			"agy",
		]);
	});

	it("omits only the providers hidden in settings", () => {
		const entries = selectRailUsage(
			[
				account({}),
				account({ agent: "codex" }),
				account({ agent: "agy", windows: [quotaWindow("gemini-5h", 5)] }),
			],
			null,
			{ hiddenProviders: ["codex"] },
		);
		expect(entries.map((entry) => entry.account.agent)).toEqual([
			"claude",
			"agy",
		]);
	});

	it("keeps two chosen Claude accounts across a change of default and list order", () => {
		const work = account({ accountKey: "work", quotaIdentity: "team" });
		const personal = account({ accountKey: "personal", isDefault: false });
		const ids = railUsageAccounts([work, personal], "claude").map(
			({ id }) => id,
		);
		const entries = selectRailUsage(
			[
				personal,
				account({ accountKey: "other" }),
				{ ...work, accountKey: "new-profile", isDefault: false },
			],
			null,
			{ selectedAccounts: { claude: ids } },
		);
		expect(entries.map(({ account }) => account.accountKey)).toEqual([
			"personal",
			"new-profile",
		]);
	});

	it("keeps both local and linked pins when the linked accounts arrive", () => {
		const login = account({ accountKey: "work", quotaIdentity: "team" });
		const linked = account({ accountKey: "router:work" });
		const merged = { ...linked, login };
		for (const previous of [login, linked]) {
			const ids = railUsageAccounts([previous], "claude").map(({ id }) => id);
			const entries = selectRailUsage([merged], null, {
				selectedAccounts: { claude: ids },
			});
			expect(entries.map(({ account }) => account.accountKey)).toEqual([
				"router:work",
			]);
		}
	});

	it("does not substitute a different login when a pinned account is unavailable", () => {
		const choices = railUsageAccounts(
			[account({ accountKey: "work" })],
			"claude",
		);
		expect(
			selectRailUsage([account({ accountKey: "other" })], null, {
				selectedAccounts: { claude: choices.map(({ id }) => id) },
			}),
		).toEqual([]);
	});

	it("does not pin the next Codex login at the same profile path", () => {
		const login = account({
			agent: "codex",
			accountKey: "/profiles/work/auth.json",
			email: "first@example.com",
		});
		const ids = railUsageAccounts([login], "codex").map(({ id }) => id);
		expect(
			selectRailUsage([{ ...login, email: "second@example.com" }], null, {
				selectedAccounts: { codex: ids },
			}),
		).toEqual([]);
	});

	it("shows pdev after the other logins, and not when it has no limit", () => {
		const pdev = {
			agent: "pdev" as const,
			accountKey: "pdev",
			email: null,
			label: null,
			plan: null,
			windows: [{ ...quotaWindow("monthly", 35), spentUsd: 7, limitUsd: 20 }],
		};
		const logins = [account({}), account({ agent: "codex" })];
		expect(
			selectRailUsage(logins, pdev, { customized: true }).map(
				(entry) => entry.account.agent,
			),
		).toEqual(["claude", "codex", "pdev"]);
		expect(selectRailUsage(logins, pdev)).toEqual(selectRailUsage(logins));
		expect(
			selectRailUsage([account({})], pdev).map((entry) => entry.account.agent),
		).toEqual(["claude", "pdev"]);
		expect(selectRailUsage([], { ...pdev, windows: [] })).toEqual([]);
		expect(
			selectRailUsage(logins, pdev, { hiddenProviders: ["pdev"] }),
		).toEqual(selectRailUsage(logins));
	});

	it("caps a ring at 100 percent", () => {
		const [entry] = selectRailUsage([
			account({ windows: [quotaWindow("seven_day", 101)] }),
		]);
		expect(entry?.rings.map((ring) => ring.usedPercent)).toEqual([100]);
	});

	it("picks the tightest rings before capping them", () => {
		const [entry] = selectRailUsage([
			account({
				windows: [
					quotaWindow("five_hour", 100),
					quotaWindow("seven_day", 101),
					quotaWindow("overage", 102),
				],
			}),
		]);
		expect(entry?.rings.map((ring) => ring.id)).toEqual([
			"seven_day",
			"overage",
		]);
	});

	it("names an account by its email, else by its typed name", () => {
		const name = (overrides: Partial<UsageAccount>) =>
			selectRailUsage([account(overrides)])[0]?.name;
		expect(name({ email: "kiet@work.example", label: "cloud" })).toBe(
			"kiet@work.example",
		);
		expect(name({ label: "personal", sourceLabel: "…QAAA" })).toBe("personal");
	});

	it("keeps the two tightest Google windows in host order when there are more", () => {
		const [agy] = selectRailUsage([
			account({
				agent: "agy",
				windows: [
					quotaWindow("gemini-5h", 70),
					quotaWindow("gemini-daily", 10),
					quotaWindow("gemini-weekly", 30),
					quotaWindow("3p-5h", 95),
				],
			}),
		]);
		expect(agy?.rings.map((ring) => ring.id)).toEqual([
			"gemini-5h",
			"gemini-weekly",
		]);
	});

	it("omits the Google meter when only third-party quota is available", () => {
		expect(
			selectRailUsage([
				account({ agent: "agy", windows: [quotaWindow("3p-weekly", 0)] }),
			]),
		).toEqual([]);
	});
});
