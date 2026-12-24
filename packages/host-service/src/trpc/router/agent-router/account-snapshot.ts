import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { z } from "zod";
import { readAccountOrder } from "../usage/account-order";
import type { RouterCaller } from "./client";
import { localDefaultAgents } from "./route-state";
import { type RouterAccount, routerAccount } from "./types";

interface Scope {
	organizationId: string;
	session: string | null;
}

// The host calls the router with its own session, including for background sync and relayed requests.
export async function accountScope({
	organizationId,
	apiAuth,
}: RouterCaller): Promise<Scope> {
	const session = await apiAuth?.getSessionScope?.().catch(() => null);
	return { organizationId, session: session ?? null };
}

const snapshot = z.object({
	session: z.string(),
	accounts: z.array(routerAccount),
});

function snapshotPath(home: string, organizationId: string) {
	return join(home, "state", `agent-accounts-${organizationId}`);
}

let revision = 0;
const lastSaved = new Map<string, number>();
let writing = Promise.resolve();

export function nextSnapshotRevision() {
	return ++revision;
}

function updateSnapshot(
	scope: Scope,
	version: number,
	update: () => Promise<void>,
) {
	const run = writing.then(async () => {
		if (version <= (lastSaved.get(scope.organizationId) ?? 0)) return;
		lastSaved.set(scope.organizationId, version);
		await update();
	});
	writing = run.catch(() => undefined);
	return run;
}

export function cacheRouterAccounts(
	scope: Scope,
	accounts: RouterAccount[],
	version: number,
) {
	return updateSnapshot(scope, version, () => writeSnapshot(scope, accounts));
}

async function writeSnapshot(
	{ organizationId, session }: Scope,
	accounts: RouterAccount[],
	home = resolveAppHomeDir(),
) {
	if (!session) return;
	const path = snapshotPath(home, organizationId);
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		const data = snapshot.parse({ session, accounts });
		await mkdir(dirname(path), { recursive: true });
		await writeFile(temporary, JSON.stringify(data), { mode: 0o600 });
		await rename(temporary, path);
	} catch (error) {
		await rm(temporary, { force: true }).catch(() => {});
		console.warn("[host-service] could not cache router accounts", error);
	}
}

async function cachedAccounts(
	{ organizationId, session }: Scope,
	home: string,
) {
	if (!session) return [];
	try {
		const raw = await readFile(snapshotPath(home, organizationId), "utf8");
		const data = snapshot.parse(JSON.parse(raw));
		return data.session === session ? data.accounts : [];
	} catch {
		return [];
	}
}

export function forgetCachedRouterAccount(scope: Scope, id: string) {
	return updateSnapshot(scope, nextSnapshotRevision(), async () => {
		const accounts = await cachedAccounts(scope, resolveAppHomeDir());
		const remaining = accounts.filter((account) => account.id !== id);
		if (remaining.length !== accounts.length)
			await writeSnapshot(scope, remaining);
	});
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
