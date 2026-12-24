import { AGENT_ROUTER_URL } from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, queryProcedure, router } from "../../index";
import {
	forgetAccount,
	hasAvailableQuota,
	moveAccountToFront,
	readAccountOrder,
	routerOrderKey,
} from "../usage/account-order";
import {
	accountScope,
	cacheRouterAccounts,
	forgetCachedRouterAccount,
	nextSnapshotRevision,
	readAccountSnapshot,
} from "./account-snapshot";
import { callRouter, type RouterCaller } from "./client";
import {
	clearLocalDefault,
	localDefaultAgents,
	syncRouteState,
} from "./route-state";
import type { RouterAccount, RouterMember, RouterPdevUsage } from "./types";

const READ_TIMEOUT_MS = 20_000;
const DAYS = z.number().int().min(1).max(365);
const AGENT = z.enum(["claude", "codex", "pdev", "agy"]);

export function caller(ctx: {
	apiAuth?: RouterCaller["apiAuth"];
	organizationId: string;
}): RouterCaller {
	return {
		apiAuth: ctx.apiAuth,
		organizationId: ctx.organizationId,
	};
}

export async function listAndSyncRouterAccounts(
	target: RouterCaller,
): Promise<RouterAccount[]> {
	const version = nextSnapshotRevision();
	const scope = await accountScope(target);
	const { accounts } = await callRouter<{ accounts: RouterAccount[] }>(
		target,
		"/v1/accounts",
	).catch(async (error: unknown) => {
		if (
			error instanceof TRPCError &&
			(error.code === "UNAUTHORIZED" || error.code === "FORBIDDEN")
		) {
			await cacheRouterAccounts(scope, [], nextSnapshotRevision());
		}
		throw error;
	});
	if (scope.session && scope.session === (await accountScope(target)).session) {
		await cacheRouterAccounts(scope, accounts, version);
	}
	await syncRouteState(accounts, AGENT_ROUTER_URL, target.organizationId);
	return accounts;
}

/** The router already has the change, so a failed read must not report it as failed. */
async function syncAfterChange(target: RouterCaller): Promise<RouterAccount[]> {
	try {
		return await listAndSyncRouterAccounts(target);
	} catch (error) {
		console.warn(
			"[host-service] could not read agent accounts after a change:",
			error instanceof Error ? error.message : error,
		);
		return [];
	}
}

/** The first account of an agent is used at once; a later one leaves the default alone. */
async function syncAfterAdd(
	target: RouterCaller,
	{ agent, id }: RouterAccount,
): Promise<void> {
	const accounts = await syncAfterChange(target);
	const isFirst =
		accounts.filter((account) => account.agent === agent).length === 1;
	if (isFirst && agent !== "pdev") {
		await clearLocalDefault(agent);
		moveAccountToFront(agent, routerOrderKey(id));
	}
}

async function added(
	ctx: Parameters<typeof caller>[0],
	body: Record<string, unknown>,
): Promise<{ account: RouterAccount }> {
	const target = caller(ctx);
	const result = await callRouter<{ account: RouterAccount }>(
		target,
		"/v1/accounts",
		{ method: "POST", body },
	);
	await syncAfterAdd(target, result.account);
	return result;
}

/** The router answers with no account, so the account is read first: a failed read changes nothing. */
export async function makeRouterAccountDefault(
	target: RouterCaller,
	id: string,
	forChat?: "codex" | "claude",
): Promise<{ account: RouterAccount }> {
	const account = (await listAndSyncRouterAccounts(target)).find(
		(candidate) => candidate.id === id,
	);
	if (!account) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "This account is no longer in Paradev.",
		});
	}
	const eligible = (a: RouterAccount) =>
		a.agent === forChat && a.status === "ok" && hasAvailableQuota(a.quota);
	if (forChat && !eligible(account)) throw new TRPCError({ code: "CONFLICT" });
	const result = await callRouter<{ account?: RouterAccount }>(
		target,
		`/v1/accounts/${id}/default`,
		{ method: "POST" },
	);
	if (account.agent !== "pdev") {
		await clearLocalDefault(account.agent);
		moveAccountToFront(account.agent, routerOrderKey(id));
	}
	const synced = (await syncAfterChange(target)).find(
		(candidate) => candidate.id === id,
	);
	if (forChat && (!synced?.isDefault || !eligible(synced)))
		throw new TRPCError({ code: "CONFLICT" });
	return {
		account: synced ?? result.account ?? { ...account, isDefault: true },
	};
}

export function renameRouterAccount(
	target: RouterCaller,
	id: string,
	label: string | null,
): Promise<{ account: RouterAccount }> {
	return callRouter<{ account: RouterAccount }>(target, `/v1/accounts/${id}`, {
		method: "PATCH",
		body: { label },
	});
}

async function changed<T>(
	ctx: Parameters<typeof caller>[0],
	change: (target: RouterCaller) => Promise<T>,
): Promise<T> {
	const target = caller(ctx);
	const result = await change(target);
	await syncAfterChange(target);
	return result;
}

export const agentRouterRouter = router({
	accountSnapshot: queryProcedure.query(async ({ ctx }) =>
		readAccountSnapshot(await accountScope(ctx)),
	),
	accounts: queryProcedure
		.meta({ timeoutMs: READ_TIMEOUT_MS })
		.query(async ({ ctx }) => ({
			accounts: await listAndSyncRouterAccounts(caller(ctx)),
			localDefaultAgents: localDefaultAgents(),
			accountOrder: readAccountOrder(),
		})),

	addClaudeToken: protectedProcedure
		.input(
			z.object({
				token: z.string().min(1),
				label: z.string().max(100).nullish(),
			}),
		)
		.mutation(({ ctx, input }) =>
			added(ctx, {
				agent: "claude",
				kind: "subscription",
				token: input.token,
				label: input.label ?? null,
			}),
		),

	addApiKey: protectedProcedure
		.input(
			z.object({
				agent: AGENT,
				key: z.string().min(8),
				label: z.string().max(100).nullish(),
			}),
		)
		.mutation(({ ctx, input }) =>
			added(ctx, {
				agent: input.agent,
				kind: "api_key",
				key: input.key,
				label: input.label ?? null,
			}),
		),

	startChatgptSignIn: protectedProcedure.mutation(({ ctx }) =>
		callRouter<{
			id: string;
			userCode: string;
			verificationUrl: string;
			intervalSeconds: number;
		}>(caller(ctx), "/v1/accounts/codex/device", {
			method: "POST",
			body: {},
		}),
	),

	pollChatgptSignIn: protectedProcedure
		.input(z.object({ id: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const target = caller(ctx);
			const result = await callRouter<
				{ status: "pending" } | { status: "done"; account: RouterAccount }
			>(target, `/v1/accounts/codex/device/${encodeURIComponent(input.id)}`, {
				method: "POST",
			});
			if (result.status === "done") await syncAfterAdd(target, result.account);
			return result;
		}),

	setDefault: protectedProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(({ ctx, input }) =>
			makeRouterAccountDefault(caller(ctx), input.id),
		),

	refreshQuota: protectedProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(({ ctx, input }) =>
			changed(ctx, (target) =>
				callRouter<{ account: RouterAccount }>(
					target,
					`/v1/accounts/${input.id}/quota`,
					{ method: "POST" },
				),
			),
		),

	rename: protectedProcedure
		.input(
			z.object({
				id: z.string().uuid(),
				label: z.string().trim().max(80).nullable(),
			}),
		)
		.mutation(({ ctx, input }) =>
			changed(ctx, (target) =>
				renameRouterAccount(target, input.id, input.label || null),
			),
		),

	remove: protectedProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			const target = caller(ctx);
			const scope = await accountScope(target);
			const result = await callRouter<{
				removed: boolean;
				defaultAccountId: string | null;
			}>(target, `/v1/accounts/${input.id}`, { method: "DELETE" });
			await forgetCachedRouterAccount(scope, input.id);
			await syncAfterChange(target);
			forgetAccount(routerOrderKey(input.id));
			return result;
		}),

	pdevUsage: queryProcedure
		.meta({ timeoutMs: READ_TIMEOUT_MS })
		.input(z.object({ sessionId: z.string().min(1).nullish() }).nullish())
		.query(({ ctx, input }) =>
			callRouter<RouterPdevUsage>(
				caller(ctx),
				input?.sessionId
					? `/v1/me/pdev/usage?session=${encodeURIComponent(input.sessionId)}`
					: "/v1/me/pdev/usage",
			),
		),

	/** Owners and admins only; the router checks the role with Superset. */
	organizationMembers: queryProcedure
		.meta({ timeoutMs: READ_TIMEOUT_MS })
		.input(z.object({ days: DAYS }))
		.query(({ ctx, input }) =>
			callRouter<{ linked: boolean; days: number; members: RouterMember[] }>(
				caller(ctx),
				`/v1/org/members?days=${input.days}`,
			),
		),
});
