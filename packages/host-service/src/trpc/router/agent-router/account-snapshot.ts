import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { z } from "zod";
import { readAccountOrder } from "../usage/account-order";
import { localDefaultAgents } from "./route-state";
import { type RouterAccount, routerAccount } from "./types";

interface Scope {
	organizationId: string;
	userId?: string;
}

const snapshot = z.object({
	userId: z.string(),
	accounts: z.array(routerAccount),
});

function snapshotPath(home: string, organizationId: string) {
	return join(home, "state", `agent-accounts-${organizationId}`);
}

export async function cacheRouterAccounts(
	{ organizationId, userId }: Scope,
	accounts: RouterAccount[],
	home = resolveAppHomeDir(),
) {
	if (!userId) return;
	const path = snapshotPath(home, organizationId);
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		const data = snapshot.parse({ userId, accounts });
		await mkdir(dirname(path), { recursive: true });
		await writeFile(temporary, JSON.stringify(data), { mode: 0o600 });
		await rename(temporary, path);
	} catch (error) {
		await rm(temporary, { force: true }).catch(() => {});
		console.warn("[host-service] could not cache router accounts", error);
	}
}

async function cachedAccounts({ organizationId, userId }: Scope, home: string) {
	if (!userId) return [];
	try {
		const raw = await readFile(snapshotPath(home, organizationId), "utf8");
		const data = snapshot.parse(JSON.parse(raw));
		return data.userId === userId ? data.accounts : [];
	} catch {
		return [];
	}
}

export async function forgetCachedRouterAccount(scope: Scope, id: string) {
	const accounts = await cachedAccounts(scope, resolveAppHomeDir());
	const remaining = accounts.filter((account) => account.id !== id);
	if (remaining.length !== accounts.length)
		await cacheRouterAccounts(scope, remaining);
}

export async function readAccountSnapshot(
	scope: Scope,
	home = resolveAppHomeDir(),
) {
	return {
		accounts: await cachedAccounts(scope, home),
		localDefaultAgents: localDefaultAgents(home),
		accountOrder: readAccountOrder(home),
	};
}
