import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import type { UsageAccount } from "./types";

export const ORDERED_AGENTS = ["claude", "codex", "agy"] as const;
export type OrderedAgent = (typeof ORDERED_AGENTS)[number];

const ROUTER_PREFIX = "router:";
const LOCAL_PREFIX = "local:";

export const routerOrderKey = (id: string) => `${ROUTER_PREFIX}${id}`;
export const localOrderKey = (selection: string | null) =>
	`${LOCAL_PREFIX}${selection ?? ""}`;

export interface OrderEntry {
	agent: OrderedAgent;
	key: string;
}

function orderPath(home: string): string {
	return join(home, "state", "account-order");
}

function isOrderEntry(value: unknown): value is OrderEntry {
	const entry = value as Partial<OrderEntry> | null;
	return (
		typeof entry?.key === "string" &&
		ORDERED_AGENTS.includes(entry.agent as OrderedAgent)
	);
}

/** One list for every agent, so an account that serves several agents has one place. Empty until the person orders their accounts. */
export function readAccountOrder(home = resolveAppHomeDir()): OrderEntry[] {
	try {
		const parsed: unknown = JSON.parse(readFileSync(orderPath(home), "utf8"));
		return Array.isArray(parsed) ? parsed.filter(isOrderEntry) : [];
	} catch {
		return [];
	}
}

export function agentOrder(
	order: readonly OrderEntry[],
	agent: OrderedAgent,
): string[] {
	return order.filter((entry) => entry.agent === agent).map(({ key }) => key);
}

export function writeAccountOrder(
	order: readonly OrderEntry[],
	home = resolveAppHomeDir(),
): void {
	const seen = new Set<string>();
	const unique = order.filter(({ agent, key }) => {
		const id = `${agent}\n${key}`;
		return !seen.has(id) && seen.add(id);
	});
	mkdirSync(join(home, "state"), { recursive: true });
	const target = orderPath(home);
	const temporary = `${target}.${randomUUID()}.tmp`;
	writeFileSync(
		temporary,
		JSON.stringify(unique.map(({ agent, key }) => ({ agent, key }))),
	);
	renameSync(temporary, target);
}

export function moveAccountToFront(
	agent: OrderedAgent,
	key: string,
	home = resolveAppHomeDir(),
): void {
	writeAccountOrder([{ agent, key }, ...readAccountOrder(home)], home);
}

export function routerIdsInOrder(order: readonly string[]): string[] {
	return order
		.filter((key) => key.startsWith(ROUTER_PREFIX))
		.map((key) => key.slice(ROUTER_PREFIX.length));
}

const SIGNED_OUT = new Set<UsageAccount["status"]>([
	"signed_out",
	"token_expired",
]);

/** A window with ":" in its id, or the Sonnet week, limits one model only. */
function limitsEveryModel(windowId: string): boolean {
	return !windowId.includes(":") && windowId !== "seven_day_sonnet";
}

export function isLocalAccountUsable(account: UsageAccount): boolean {
	if (SIGNED_OUT.has(account.status)) return false;
	return !account.windows.some(
		(window) => limitsEveryModel(window.id) && window.usedPercent >= 100,
	);
}

export type LaunchTarget =
	| { kind: "router" }
	| { kind: "local"; selection: string | null };

/**
 * The account a new launch uses: the first one in the order that can take
 * work. The router tries its own accounts in order, so any router entry
 * stands for all of them.
 */
export function launchTarget(
	order: readonly string[],
	{
		routed,
		localAccounts,
	}: { routed: boolean; localAccounts: readonly UsageAccount[] },
): LaunchTarget | null {
	for (const key of order) {
		if (key.startsWith(ROUTER_PREFIX)) {
			if (routed) return { kind: "router" };
			continue;
		}
		if (!key.startsWith(LOCAL_PREFIX)) continue;
		const selection = key.slice(LOCAL_PREFIX.length) || null;
		const account = localAccounts.find(
			(candidate) => candidate.selection === selection,
		);
		if (account && isLocalAccountUsable(account))
			return { kind: "local", selection };
	}
	return null;
}
