import { z } from "zod";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { agentRouterUrl, callRouter, type RouterCaller } from "./client";
import { syncRouteState } from "./route-state";
import type {
	RouterAccount,
	RouterMember,
	RouterPdevUsage,
	RouterUsage,
} from "./types";

const READ_TIMEOUT_MS = 20_000;
const DAYS = z.number().int().min(1).max(365).default(30);
const AGENT = z.enum(["claude", "codex", "pdev"]);

function caller(ctx: {
	apiAuth?: RouterCaller["apiAuth"];
	organizationId: string;
}): RouterCaller {
	return { apiAuth: ctx.apiAuth, organizationId: ctx.organizationId };
}

export async function listAndSyncRouterAccounts(
	target: RouterCaller,
): Promise<RouterAccount[]> {
	const { accounts } = await callRouter<{ accounts: RouterAccount[] }>(
		target,
		"/v1/accounts",
	);
	await syncRouteState(accounts, target.routerUrl ?? agentRouterUrl());
	return accounts;
}

async function changed<T>(
	ctx: Parameters<typeof caller>[0],
	change: (target: RouterCaller) => Promise<T>,
): Promise<T> {
	const target = caller(ctx);
	const result = await change(target);
	await listAndSyncRouterAccounts(target);
	return result;
}

export const agentRouterRouter = router({
	accounts: queryProcedure
		.meta({ timeoutMs: READ_TIMEOUT_MS })
		.query(async ({ ctx }) => ({
			routerUrl: agentRouterUrl(),
			accounts: await listAndSyncRouterAccounts(caller(ctx)),
		})),

	addClaudeToken: protectedProcedure
		.input(
			z.object({
				token: z.string().min(1),
				label: z.string().max(100).nullish(),
				email: z.string().max(320).nullish(),
			}),
		)
		.mutation(({ ctx, input }) =>
			changed(ctx, (target) =>
				callRouter<{ account: RouterAccount }>(target, "/v1/accounts", {
					method: "POST",
					body: {
						agent: "claude",
						kind: "subscription",
						token: input.token,
						label: input.label ?? null,
						email: input.email ?? null,
					},
				}),
			),
		),

	addApiKey: protectedProcedure
		.input(
			z.object({
				agent: AGENT,
				key: z.string().min(8),
				provider: z.string().max(40).nullish(),
				label: z.string().max(100).nullish(),
			}),
		)
		.mutation(({ ctx, input }) =>
			changed(ctx, (target) =>
				callRouter<{ account: RouterAccount }>(target, "/v1/accounts", {
					method: "POST",
					body: {
						agent: input.agent,
						kind: "api_key",
						key: input.key,
						provider: input.provider ?? undefined,
						label: input.label ?? null,
					},
				}),
			),
		),

	startChatgptSignIn: protectedProcedure
		.input(z.object({ label: z.string().max(100).nullish() }).nullish())
		.mutation(({ ctx, input }) =>
			callRouter<{
				id: string;
				userCode: string;
				verificationUrl: string;
				intervalSeconds: number;
			}>(caller(ctx), "/v1/accounts/codex/device", {
				method: "POST",
				body: { label: input?.label ?? null },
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
			if (result.status === "done") await listAndSyncRouterAccounts(target);
			return result;
		}),

	rename: protectedProcedure
		.input(
			z.object({
				id: z.string().uuid(),
				label: z.string().max(100).nullable(),
			}),
		)
		.mutation(({ ctx, input }) =>
			callRouter<{ account: RouterAccount }>(
				caller(ctx),
				`/v1/accounts/${input.id}`,
				{ method: "PATCH", body: { label: input.label } },
			),
		),

	setDefault: protectedProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(({ ctx, input }) =>
			changed(ctx, (target) =>
				callRouter<{ account: RouterAccount }>(
					target,
					`/v1/accounts/${input.id}/default`,
					{ method: "POST" },
				),
			),
		),

	reorder: protectedProcedure
		.input(z.object({ agent: AGENT, ids: z.array(z.string().uuid()).min(1) }))
		.mutation(({ ctx, input }) =>
			changed(ctx, (target) =>
				callRouter<{ accounts: RouterAccount[] }>(
					target,
					"/v1/accounts/order",
					{ method: "POST", body: input },
				),
			),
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

	remove: protectedProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(({ ctx, input }) =>
			changed(ctx, (target) =>
				callRouter<{ removed: boolean; defaultAccountId: string | null }>(
					target,
					`/v1/accounts/${input.id}`,
					{ method: "DELETE" },
				),
			),
		),

	myUsage: queryProcedure
		.meta({ timeoutMs: READ_TIMEOUT_MS })
		.input(z.object({ days: DAYS }).nullish())
		.query(({ ctx, input }) =>
			callRouter<RouterUsage>(
				caller(ctx),
				`/v1/me/usage?days=${input?.days ?? 30}`,
			),
		),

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
		.input(z.object({ days: DAYS }).nullish())
		.query(({ ctx, input }) =>
			callRouter<{ linked: boolean; days: number; members: RouterMember[] }>(
				caller(ctx),
				`/v1/org/members?days=${input?.days ?? 30}`,
			),
		),
});
