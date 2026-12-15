import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	agentOrder,
	launchTarget,
	localOrderKey,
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
