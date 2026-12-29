import { db, dbWs } from "@superset/db/client";
import { pages, pageToolGrants } from "@superset/db/schema";
import { MAX_PAGE_TOOL_NAME_LENGTH } from "@superset/shared/page-tools";
import type { TRPCRouterRecord } from "@trpc/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { and, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { env } from "../../../env";
import { connectionStillHolds } from "../../../lib/connectors/account-identity";
import { pluginToolCallObserver } from "../../../lib/plugin-activation";
import { personProcedure, userError } from "../../../trpc";
import { AmbiguousPluginError } from "../../plugins/connections";
import { buildPluginServer, resolveTarget } from "../../plugins/proxy";
import { requireActiveOrgMembership } from "../../utils/active-org";
import { loadPageShareRole } from "../access";
import { approvedMarketplace } from "./approved-marketplace";
import {
	callPageTool,
	pageToolAccess,
	pinForGrant,
	saveGrant,
} from "./call-page-tool";
import { callPluginTool } from "./call-plugin-tool";
import { installedPluginInfo } from "./plugin-info";

const name = z.string().min(1).max(MAX_PAGE_TOOL_NAME_LENGTH);

const toolRateLimit =
	env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? new Ratelimit({
				redis: new Redis({
					url: env.KV_REST_API_URL,
					token: env.KV_REST_API_TOKEN,
				}),
				limiter: Ratelimit.slidingWindow(120, "1 m"),
				prefix: "ratelimit:page:tools",
			})
		: null;

async function readablePage(
	pageId: string,
	organizationId: string,
	userId: string,
) {
	const [page] = await db
		.select()
		.from(pages)
		.where(and(eq(pages.id, pageId), eq(pages.organizationId, organizationId)))
		.limit(1);
	if (
		!page ||
		pageToolAccess(page, userId, await loadPageShareRole(page, userId)) ===
			"not_found"
	) {
		throw userError({
			code: "NOT_FOUND",
			message: "Page not found",
			i18nKey: "serverError.page.pageNotFound",
		});
	}
	return page;
}

async function withinRateLimit(key: string): Promise<boolean> {
	if (!toolRateLimit) return true;
	try {
		return (await toolRateLimit.limit(key)).success;
	} catch (error) {
		console.error("[page/tools] rate limiter unavailable:", error);
		return true;
	}
}

async function describedMarketplace(userId: string, plugin: string) {
	try {
		return (await installedPluginInfo(userId, plugin))?.marketplace;
	} catch (error) {
		if (error instanceof AmbiguousPluginError) return undefined;
		throw error;
	}
}

export const pageToolRouter = {
	callTool: personProcedure
		.input(
			z.object({
				pageId: z.string().uuid(),
				plugin: name,
				tool: name,
				args: z.record(z.string(), z.unknown()).default({}),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const userId = ctx.session.user.id;
			const page = await readablePage(input.pageId, organizationId, userId);
			if (!(await withinRateLimit(`${userId}:${page.id}`))) {
				return {
					status: "error" as const,
					code: "rate_limited" as const,
					message: "Too many tool calls from this page; slow down",
				};
			}
			return callPageTool(
				{
					findGrant: async (pageId, viewerId, plugin) => {
						const [grant] = await db
							.select({
								connectionId: pageToolGrants.connectionId,
								marketplace: pageToolGrants.marketplace,
							})
							.from(pageToolGrants)
							.where(
								and(
									eq(pageToolGrants.pageId, pageId),
									eq(pageToolGrants.userId, viewerId),
									eq(pageToolGrants.plugin, plugin),
								),
							)
							.limit(1);
						return grant ?? null;
					},
					resolveTarget,
					callTool: (target, tool, args) =>
						callPluginTool(target, tool, args, (resolved) =>
							buildPluginServer(resolved, {
								observe: ctx.client?.telemetryOff
									? undefined
									: pluginToolCallObserver({
											userId,
											organizationId,
											plugin: resolved.plugin,
											marketplace: resolved.marketplace,
											caller: "page",
										}),
							}),
						),
					pluginInfo: installedPluginInfo,
					approvedMarketplace,
					pinGrant: async (
						pageId,
						viewerId,
						plugin,
						connectionId,
						marketplace,
					) => {
						const saved = await db
							.update(pageToolGrants)
							.set({ connectionId, marketplace })
							.where(
								and(
									eq(pageToolGrants.pageId, pageId),
									eq(pageToolGrants.userId, viewerId),
									eq(pageToolGrants.plugin, plugin),
									isNull(pageToolGrants.connectionId),
									or(
										isNull(pageToolGrants.marketplace),
										eq(pageToolGrants.marketplace, marketplace),
									),
								),
							)
							.returning({ plugin: pageToolGrants.plugin });
						return saved.length > 0;
					},
				},
				{
					pageId: page.id,
					userId,
					organizationId,
					plugin: input.plugin,
					tool: input.tool,
					args: input.args,
				},
			);
		}),

	grantTool: personProcedure
		.input(
			z.object({
				pageId: z.string().uuid(),
				plugin: name,
				/** The plugin the prompt described. Released clients do not send it. */
				marketplace: name.optional(),
				connectionId: z.string().uuid().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const userId = ctx.session.user.id;
			const page = await readablePage(input.pageId, organizationId, userId);
			const marketplace =
				input.marketplace ?? (await describedMarketplace(userId, input.plugin));
			const resolved = input.connectionId
				? null
				: await resolveTarget({
						userId,
						organizationId,
						plugin: input.plugin,
						marketplace,
						connectionId: null,
					}).catch(() => null);
			const connectionId =
				input.connectionId ?? (resolved ? pinForGrant(resolved) : null);
			const storedAccessToken =
				resolved && "storedAccessToken" in resolved
					? resolved.storedAccessToken
					: undefined;
			return dbWs.transaction((tx) =>
				saveGrant(
					async () =>
						!connectionId ||
						!storedAccessToken ||
						connectionStillHolds(tx, connectionId, storedAccessToken),
					async () => {
						await tx
							.insert(pageToolGrants)
							.values({
								pageId: page.id,
								userId,
								plugin: input.plugin,
								connectionId,
								marketplace,
							})
							.onConflictDoUpdate({
								target: [
									pageToolGrants.pageId,
									pageToolGrants.userId,
									pageToolGrants.plugin,
								],
								set: { connectionId, marketplace },
							});
					},
				),
			);
		}),
} satisfies TRPCRouterRecord;
