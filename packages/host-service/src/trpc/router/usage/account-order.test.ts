import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	agentOrder,
	forgetAccount,
	inAccountOrderQueue,
	isOrderKey,
	launchTarget,
	localOrderKey,
	mergeAccountOrder,
	moveAccountToFront,
	readAccountOrder,
	routerIdsInOrder,
	routerOrderKey,
	writeAccountOrder,
} from "./account-order";
import type { UsageAccount } from "./types";

function local(overrides: Partial<UsageAccount>): UsageAccount {
	return {
		agent: "claude",
		credentialKind: "subscription",
		accountKey: overrides.selection ?? "system",
		sourceLabel: "~/.claude",
		email: null,
		plan: null,
		status: "ok",
		statusDetail: null,
		windows: [],
		creditsBalance: null,
		extraUsage: null,
		selection: null,
		isDefault: false,
		fetchedAt: new Date(0),
		...overrides,
	};
}

const full = (id: string) => ({
	id,
	label: id,
	usedPercent: 100,
	resetsAt: null,
});

test("a launch uses the first account in the order that can take work", () => {
	const order = [
		localOrderKey("/home/a/.claude-2"),
		routerOrderKey("managed"),
		localOrderKey(null),
	];
	const second = local({ selection: "/home/a/.claude-2" });
	const pick = (accounts: UsageAccount[], routed = true) =>
		launchTarget(order, { routed, localAccounts: accounts });

	expect(pick([second, local({})])).toEqual({
		kind: "local",
		selection: "/home/a/.claude-2",
	});
	expect(
		pick([{ ...second, windows: [full("seven_day")] }, local({})]),
	).toEqual({ kind: "router" });
	expect(
		pick([{ ...second, windows: [full("weekly_scoped:Fable")] }, local({})]),
	).toEqual({ kind: "local", selection: "/home/a/.claude-2" });
	expect(
		pick([{ ...second, status: "token_expired" }, local({})], false),
	).toEqual({ kind: "local", selection: null });
	expect(pick([], false)).toBeNull();
});

test("one order holds every agent, and a picked account moves to the front", async () => {
	const home = await mkdtemp(join(tmpdir(), "account-order-"));
	try {
		expect(readAccountOrder(home)).toEqual([]);
		writeAccountOrder(
			[
				{ agent: "codex", key: routerOrderKey("a") },
				{ agent: "claude", key: localOrderKey(null) },
				{ agent: "codex", key: localOrderKey(null) },
			],
			home,
		);
		moveAccountToFront("codex", localOrderKey("/home/a/.codex-2"), home);
		moveAccountToFront("codex", localOrderKey(null), home);
		const order = readAccountOrder(home);
		expect(order.map(({ agent, key }) => `${agent} ${key}`)).toEqual([
			"codex local:",
			"codex local:/home/a/.codex-2",
			"codex router:a",
			"claude local:",
		]);
		expect(routerIdsInOrder(agentOrder(order, "codex"))).toEqual(["a"]);
		expect(agentOrder(order, "agy")).toEqual([]);
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});

test("an account the order does not name comes after the named ones", () => {
	const spare = local({ selection: "/home/a/.claude-2" });
	const exhausted = { ...local({}), windows: [full("seven_day")] };
	const order = [localOrderKey(null)];

	expect(
		launchTarget(order, { routed: true, localAccounts: [exhausted, spare] }),
	).toEqual({ kind: "router" });
	expect(
		launchTarget(order, { routed: false, localAccounts: [exhausted, spare] }),
	).toEqual({ kind: "local", selection: "/home/a/.claude-2" });
});

test("a saved order keeps the router accounts the client did not send", () => {
	const hidden = { agent: "agy" as const, key: routerOrderKey("hidden") };
	const local = { agent: "claude" as const, key: localOrderKey("/gone") };
	const shown = { agent: "claude" as const, key: routerOrderKey("shown") };
	expect(mergeAccountOrder([hidden, local, shown], [shown])).toEqual([
		shown,
		hidden,
	]);
});

test("a merged row stores its local fallback immediately after the managed key", () => {
	const agent = "codex" as const;
	const managed = { agent, key: routerOrderKey("work") };
	const localKey = localOrderKey("/work");
	const personal = { agent, key: localOrderKey(null) };
	expect(mergeAccountOrder([], [{ ...managed, localKey }, personal])).toEqual([
		managed,
		{ agent, key: localKey },
		personal,
	]);
});

test("a removed account leaves the order", async () => {
	const home = await mkdtemp(join(tmpdir(), "account-order-"));
	try {
		writeAccountOrder(
			[
				{ agent: "claude", key: localOrderKey(null) },
				{ agent: "codex", key: localOrderKey(null) },
				{ agent: "codex", key: routerOrderKey("a") },
			],
			home,
		);
		forgetAccount(localOrderKey(null), "codex", home);
		forgetAccount(routerOrderKey("a"), undefined, home);
		expect(readAccountOrder(home)).toEqual([
			{ agent: "claude", key: localOrderKey(null) },
		]);
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});

test("an order key names a local login or a router account id", () => {
	expect(
		[
			localOrderKey(null),
			routerOrderKey("0b0e3a52-7c7e-4c58-9c0e-0d8f6f1f2a11"),
			routerOrderKey("../x"),
			"other",
		].map(isOrderKey),
	).toEqual([true, true, false, false]);
});

test("queued changes run one after the other, also after a failure", async () => {
	const seen: string[] = [];
	const slow = inAccountOrderQueue(async () => {
		await Promise.resolve();
		seen.push("first");
		throw new Error("failed");
	});
	const next = inAccountOrderQueue(async () => {
		seen.push("second");
	});
	await expect(slow).rejects.toThrow("failed");
	await next;
	expect(seen).toEqual(["first", "second"]);
});
