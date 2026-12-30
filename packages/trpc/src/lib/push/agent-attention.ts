import { timingSafeEqual } from "node:crypto";
import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	members,
	pushDevices,
	users,
} from "@superset/db/schema";
import { resolveLocale, type SupportedLocale } from "@superset/i18n/locales";
import type {
	AgentAttentionPushData,
	AgentAttentionReport,
} from "@superset/shared/agent-attention";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { waitUntil } from "@vercel/functions";
import { and, arrayContains, eq, isNull, ne, or } from "drizzle-orm";
import { canOpenWorkspace } from "../../router/cloud-workspace/access";
import { posthog } from "../analytics";
import { sandboxHostSecretFor } from "../sandbox/access";
import { createExpoPushSender, type PushSender } from "./expo-push";
import { dropTokens, queueReceiptCheck } from "./receipts";

export type ReportAgentAttentionOutcome = "ok" | "unauthorized" | "unknown";

type BodyFor = (locale: SupportedLocale) => Promise<string>;

type NotifiedWorkspace = Pick<
	typeof cloudWorkspaces.$inferSelect,
	"id" | "organizationId" | "name" | "visibility" | "createdByUserId"
>;

export async function reportAgentAttention(args: {
	workspaceId: string;
	presentedSecret: string;
	report: AgentAttentionReport;
	bodyFor: BodyFor;
}): Promise<ReportAgentAttentionOutcome> {
	const expected = Buffer.from(await sandboxHostSecretFor(args.workspaceId));
	const presented = Buffer.from(args.presentedSecret);
	if (
		expected.length !== presented.length ||
		!timingSafeEqual(expected, presented)
	) {
		return "unauthorized";
	}
	const [workspace] = await db
		.select({
			id: cloudWorkspaces.id,
			organizationId: cloudWorkspaces.organizationId,
			name: cloudWorkspaces.name,
			visibility: cloudWorkspaces.visibility,
			createdByUserId: cloudWorkspaces.createdByUserId,
		})
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.id, args.workspaceId),
				ne(cloudWorkspaces.status, "archived"),
			),
		);
	if (!workspace) return "unknown";
	waitUntil(
		pushAgentAttention({ ...args, workspace }).catch((error) => {
			console.error("[push] agent attention failed", {
				workspaceId: workspace.id,
				error: error instanceof Error ? error.message : String(error),
			});
		}),
	);
	return "ok";
}

export async function pushAgentAttention({
	workspace,
	report,
	bodyFor,
	sender = createExpoPushSender(),
	queueReceipts = queueReceiptCheck,
}: {
	workspace: NotifiedWorkspace;
	report: AgentAttentionReport;
	bodyFor: BodyFor;
	sender?: PushSender;
	queueReceipts?: typeof queueReceiptCheck;
}): Promise<void> {
	const devices = await devicesToNotify(workspace);
	if (devices.length === 0) return;

	const data: AgentAttentionPushData = {
		type: "agent_attention",
		organizationId: workspace.organizationId,
		workspaceId: workspace.id,
		terminalId: report.terminalId,
	};
	const results = await sender.send(
		await Promise.all(
			devices.map(async ({ token, locale }) => ({
				to: token,
				title: workspace.name,
				body: await bodyFor(resolveLocale([locale])),
				data,
				replaceKey: report.terminalId,
			})),
		),
	);

	const dead: string[] = [];
	const sent: { receiptId: string; token: string }[] = [];
	for (const [index, { token }] of devices.entries()) {
		const result = results[index];
		if (result?.status === "dead") dead.push(token);
		else if (result?.status === "ok") {
			sent.push({ receiptId: result.receiptId, token });
		} else {
			console.error("[push] message refused", {
				workspaceId: workspace.id,
				error: result?.error ?? "no result",
			});
		}
	}
	await dropTokens(dead);
	if (sent.length > 0) await queueReceipts(sent);
}

/** Phones of the creator and of everyone who pinned the workspace and can still open it. */
async function devicesToNotify(workspace: NotifiedWorkspace) {
	const follows = arrayContains(pushDevices.followedWorkspaceIds, [
		workspace.id,
	]);
	const rows = await db
		.selectDistinct({
			userId: pushDevices.userId,
			email: users.email,
			token: pushDevices.token,
			locale: pushDevices.locale,
		})
		.from(pushDevices)
		.innerJoin(users, eq(users.id, pushDevices.userId))
		.innerJoin(
			members,
			and(
				eq(members.userId, pushDevices.userId),
				eq(members.organizationId, workspace.organizationId),
			),
		)
		.where(
			and(
				workspace.createdByUserId
					? or(eq(pushDevices.userId, workspace.createdByUserId), follows)
					: follows,
				isNull(users.deletionRequestedAt),
			),
		);
	const emails = new Map(rows.map(({ userId, email }) => [userId, email]));
	const allowed = new Set<string>();
	await Promise.all(
		[...emails].map(async ([userId, email]) => {
			if (
				(await pushEnabledFor(userId, email)) &&
				(await canOpenWorkspace(workspace, userId))
			) {
				allowed.add(userId);
			}
		}),
	);
	return rows.filter(({ userId }) => allowed.has(userId));
}

async function pushEnabledFor(userId: string, email: string): Promise<boolean> {
	const enabled = await posthog
		.isFeatureEnabled(FEATURE_FLAGS.MOBILE_PUSH_NOTIFICATIONS, userId, {
			personProperties: { email: email.toLowerCase() },
			sendFeatureFlagEvents: false,
		})
		.catch(() => undefined);
	return enabled === true;
}
