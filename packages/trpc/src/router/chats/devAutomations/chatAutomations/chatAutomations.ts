import { db } from "@superset/db/client";
import {
	automationRuns,
	automations,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsTurns,
	users,
} from "@superset/db/schema";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { checkDevAccess } from "../../../automation/devTarget";
import { toUser } from "../../views";
import { automationViews } from "../store";
import { type DevRunStatus, devRunStatus } from "../utils/devRunStatus";

export interface ChatAutomation {
	id: string;
	name: string;
	devId: string;
	enabled: boolean;
	triggers: {
		id: string;
		kind: string;
		config: Record<string, unknown>;
		nextRunAt: Date | null;
	}[];
	triggerLabels: Record<string, string>;
	/** Null when the Dev made it itself. */
	madeBy: { id: string; name: string } | null;
	lastRun: { at: Date; status: DevRunStatus; error: string | null } | null;
	/** The viewer is the Dev's owner. */
	canChange: boolean;
}

async function assertMember(userId: string, chatId: string) {
	const [member] = await db
		.select({ userId: chatsGroupMembers.userId })
		.from(chatsGroupMembers)
		.where(
			and(
				eq(chatsGroupMembers.groupId, chatId),
				eq(chatsGroupMembers.userId, userId),
			),
		);
	if (!member)
		throw new TRPCError({ code: "NOT_FOUND", message: "Group not found" });
}

/** The automations that run in a chat, of the Devs that are in it, for any of its members. */
export async function chatAutomations(
	userId: string,
	chatId: string,
): Promise<ChatAutomation[]> {
	await assertMember(userId, chatId);
	const lastRun = db
		.select({
			at: sql`${automationRuns.createdAt}`
				.mapWith(automationRuns.createdAt)
				.as("run_at"),
			status: automationRuns.status,
			error: automationRuns.error,
			turnStatus: sql<
				(typeof chatsTurns.$inferSelect)["status"] | null
			>`${chatsTurns.status}`.as("turn_status"),
			turnError: sql<string | null>`${chatsTurns.error}`.as("turn_error"),
			superseded: chatsTurns.superseded,
		})
		.from(automationRuns)
		.leftJoin(chatsTurns, eq(chatsTurns.automationRunId, automationRuns.id))
		.where(eq(automationRuns.automationId, automations.id))
		.orderBy(desc(automationRuns.createdAt), desc(automationRuns.id))
		.limit(1)
		.as("last_run");
	const rows = await db
		.select({
			automation: getTableColumns(automations),
			maker: { id: users.id, name: users.name, email: users.email },
			runAt: lastRun.at,
			runStatus: lastRun.status,
			runError: lastRun.error,
			turnStatus: lastRun.turnStatus,
			turnError: lastRun.turnError,
			superseded: lastRun.superseded,
		})
		.from(automations)
		.innerJoin(
			chatsGroupAgents,
			and(
				eq(chatsGroupAgents.agentId, automations.devAgentId),
				eq(chatsGroupAgents.groupId, automations.devGroupId),
			),
		)
		.innerJoin(users, eq(users.id, automations.ownerUserId))
		.leftJoinLateral(lastRun, sql`true`)
		.where(eq(automations.devGroupId, chatId))
		.orderBy(desc(automations.createdAt));
	const devIds = [
		...new Set(rows.flatMap((row) => row.automation.devAgentId ?? [])),
	];
	const [views, accesses] = await Promise.all([
		automationViews(rows.map((row) => row.automation)),
		Promise.all(devIds.map((devId) => checkDevAccess(userId, devId))),
	]);
	const changeable = new Set(
		devIds.filter((_, index) => {
			const access = accesses[index];
			return access?.ok && access.canChange;
		}),
	);
	return rows.flatMap((row, index) => {
		const view = views[index];
		if (!view?.devId) return [];
		return [
			{
				id: view.id,
				name: view.name,
				devId: view.devId,
				enabled: view.enabled,
				triggers: view.triggers.map(({ id, kind, config, nextRunAt }) => ({
					id,
					kind,
					config: { ...config },
					nextRunAt,
				})),
				triggerLabels: view.triggerLabels,
				madeBy: view.createdByDev
					? null
					: { id: row.maker.id, name: toUser(row.maker).displayName },
				lastRun:
					row.runAt && row.runStatus
						? {
								at: row.runAt,
								...devRunStatus(
									{ status: row.runStatus, error: row.runError },
									row.turnStatus && row.superseded !== null
										? {
												status: row.turnStatus,
												error: row.turnError,
												superseded: row.superseded,
											}
										: null,
								),
							}
						: null,
				canChange: changeable.has(view.devId),
			},
		];
	});
}
