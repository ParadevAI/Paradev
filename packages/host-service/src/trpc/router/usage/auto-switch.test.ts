import { describe, expect, it } from "bun:test";
import {
	type AccountAutoSwitchSettings,
	AUTO_SWITCH_COOLDOWN_MS,
	type AutoSwitchDecision,
	createAutoSwitchRunner,
	pickAutoSwitchTarget,
} from "./auto-switch";
import type { UsageAccount, UsageQuotaWindow } from "./types";

const NOW = new Date("2026-11-28T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const inHours = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

function account(
	selection: string | null,
	windows: UsageQuotaWindow[],
	overrides: Partial<UsageAccount> = {},
): UsageAccount {
	return {
		agent: "claude",
		credentialKind: "subscription",
		accountKey: selection ?? "default",
		quotaIdentity: selection ?? "default",
		sourceLabel: selection ?? "~/.claude",
		email: `${selection ?? "default"}@example.com`,
		plan: "max",
		status: "ok",
		statusDetail: null,
		windows,
		creditsBalance: null,
		extraUsage: null,
		selection,
		isDefault: false,
		fetchedAt: NOW,
		...overrides,
	};
}

const claudeWindows = (
	fiveHour: number,
	sevenDay: number,
	weeklyResetHours = 72,
): UsageQuotaWindow[] => [
	{
		id: "five_hour",
		label: "5h",
		usedPercent: fiveHour,
		resetsAt: inHours(2),
	},
	{
		id: "seven_day",
		label: "Weekly",
		usedPercent: sevenDay,
		resetsAt: inHours(weeklyResetHours),
	},
];

function pick(accounts: UsageAccount[], currentSelection: string | null) {
	return pickAutoSwitchTarget({
		accounts,
		agent: "claude",
		currentSelection,
		thresholdPercent: 95,
		now: NOW,
	});
}

describe("pickAutoSwitchTarget", () => {
	it("stays while the default is under the threshold", () => {
		expect(
			pick(
				[
					account("/a", claudeWindows(94, 50)),
					account("/b", claudeWindows(0, 0)),
				],
				"/a",
			),
		).toBeNull();
	});

	it("switches when the 5-hour or the weekly window hits the threshold", () => {
		const others = [account("/b", claudeWindows(10, 10))];
		expect(
			pick([account("/a", claudeWindows(95, 10)), ...others], "/a")?.to,
		).toBe("/b");
		expect(
			pick([account("/a", claudeWindows(10, 99)), ...others], "/a")?.to,
		).toBe("/b");
	});

	it("ignores model-scoped weekly limits", () => {
		const current = account("/a", [
			...claudeWindows(10, 10),
			{
				id: "seven_day_sonnet",
				label: "Weekly · Sonnet",
				usedPercent: 100,
				resetsAt: inHours(24),
			},
		]);
		expect(
			pick([current, account("/b", claudeWindows(0, 0))], "/a"),
		).toBeNull();
	});

	it("treats a window whose reset time has passed as stale", () => {
		const current = account("/a", [
			{
				id: "five_hour",
				label: "5h",
				usedPercent: 100,
				resetsAt: new Date(NOW.getTime() - 1000),
			},
		]);
		expect(
			pick([current, account("/b", claudeWindows(0, 0))], "/a"),
		).toBeNull();
	});

	it("stays when the default's quota can't be read", () => {
		const current = account("/a", claudeWindows(100, 100), {
			status: "token_expired",
		});
		expect(
			pick([current, account("/b", claudeWindows(0, 0))], "/a"),
		).toBeNull();
	});

	it("never picks an exhausted, unreadable, API-key or same-identity account", () => {
		const accounts = [
			account("/a", claudeWindows(100, 50)),
			account("/full", claudeWindows(10, 97)),
			account("/expired", claudeWindows(0, 0), { status: "token_expired" }),
			account("/api", [], { credentialKind: "api_key" }),
			account("/twin", claudeWindows(0, 0), { quotaIdentity: "/a" }),
			account("/codex", claudeWindows(0, 0), { agent: "codex" }),
		];
		expect(pick(accounts, "/a")).toBeNull();
	});

	it("prefers the least used, then the soonest weekly reset", () => {
		const accounts = [
			account("/a", claudeWindows(100, 50)),
			account("/busy", claudeWindows(60, 60, 10)),
			account("/late", claudeWindows(5, 5, 100)),
			account("/soon", claudeWindows(10, 20, 20)),
		];
		// /late and /soon share the 0–24% bucket; /soon's weekly quota expires first.
		expect(pick(accounts, "/a")).toEqual({
			agent: "claude",
			from: "/a",
			to: "/soon",
			fromEmail: "/a@example.com",
			toEmail: "/soon@example.com",
		});
	});

	it("can switch from and to the system-default login", () => {
		expect(
			pick(
				[
					account(null, claudeWindows(100, 0)),
					account("/b", claudeWindows(0, 0)),
				],
				null,
			)?.to,
		).toBe("/b");
		expect(
			pick(
				[
					account("/b", claudeWindows(100, 0)),
					account(null, claudeWindows(0, 0)),
				],
				"/b",
			),
		).toMatchObject({ from: "/b", to: null });
	});

	it("reads Codex primary/secondary windows", () => {
		const codex = (selection: string, primary: number) =>
			account(
				selection,
				[
					{
						id: "primary",
						label: "5h",
						usedPercent: primary,
						resetsAt: inHours(1),
					},
					{
						id: "secondary",
						label: "Weekly",
						usedPercent: 0,
						resetsAt: inHours(50),
					},
				],
				{ agent: "codex" },
			);
		expect(
			pickAutoSwitchTarget({
				accounts: [codex("/x", 100), codex("/y", 0)],
				agent: "codex",
				currentSelection: "/x",
				thresholdPercent: 95,
				now: NOW,
			})?.to,
		).toBe("/y");
	});
});

describe("createAutoSwitchRunner", () => {
	function setup(settings: Partial<AccountAutoSwitchSettings>) {
		let now = NOW;
		let current: string | null = "/a";
		const applied: AutoSwitchDecision[] = [];
		const runner = createAutoSwitchRunner({
			getSettings: () => ({
				claude: false,
				codex: false,
				thresholdPercent: 95,
				...settings,
			}),
			getAccounts: async () => [
				account("/a", claudeWindows(100, 0)),
				account("/b", claudeWindows(100, 0)),
				account("/c", claudeWindows(0, 0)),
			],
			getDefaultSelection: () => current,
			applySwitch: async (decision) => {
				applied.push(decision);
				current = decision.to;
			},
			now: () => now,
			log: () => {},
		});
		return {
			runner,
			applied,
			advance: (ms: number) => {
				now = new Date(now.getTime() + ms);
			},
			setCurrent: (selection: string | null) => {
				current = selection;
			},
		};
	}

	it("does nothing while the provider's toggle is off", async () => {
		const { runner, applied } = setup({ claude: false });
		expect(await runner.run()).toEqual([]);
		expect(applied).toEqual([]);
	});

	it("switches once, records the event, and waits out the cooldown", async () => {
		const { runner, applied, advance, setCurrent } = setup({ claude: true });
		const [event] = await runner.run();
		expect(event).toMatchObject({ from: "/a", to: "/c", at: NOW });
		expect(runner.lastEvent()).toEqual(event ?? null);

		// Another host moved the default back onto a full account: no flapping
		// inside the cooldown, a switch again after it.
		setCurrent("/b");
		advance(AUTO_SWITCH_COOLDOWN_MS - 1);
		expect(await runner.run()).toEqual([]);
		advance(1);
		expect((await runner.run())[0]?.to).toBe("/c");
		expect(applied.map((decision) => decision.to)).toEqual(["/c", "/c"]);
	});
});
