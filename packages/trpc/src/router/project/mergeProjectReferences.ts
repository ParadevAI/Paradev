import type { dbWs } from "@superset/db/client";
import {
	automations,
	environmentProjects,
	environments,
	v2Workspaces,
} from "@superset/db/schema";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";

type Transaction = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

export async function mergeProjectReferences(
	tx: Transaction,
	args: {
		organizationId: string;
		userId: string;
		sourceId: string;
		targetId: string;
		dryRun?: boolean;
		checkEnvironmentAccess: () => Promise<void>;
	},
) {
	const { organizationId } = args;
	const [sourceAutomations, sourceEnvironments, sourceWorkspaces] =
		await Promise.all([
			tx
				.select({ ownerId: automations.ownerUserId })
				.from(automations)
				.where(
					and(
						eq(automations.organizationId, organizationId),
						eq(automations.v2ProjectId, args.sourceId),
					),
				),
			tx
				.select({
					environmentId: environments.id,
					scope: environments.scope,
					ownerId: environments.createdByUserId,
				})
				.from(environmentProjects)
				.innerJoin(
					environments,
					eq(environments.id, environmentProjects.environmentId),
				)
				.where(
					and(
						eq(environmentProjects.organizationId, organizationId),
						eq(environmentProjects.projectId, args.sourceId),
						eq(environments.organizationId, organizationId),
					),
				),
			tx
				.select({
					ownerId: v2Workspaces.createdByUserId,
					hostId: v2Workspaces.hostId,
					type: v2Workspaces.type,
				})
				.from(v2Workspaces)
				.where(
					and(
						eq(v2Workspaces.organizationId, organizationId),
						eq(v2Workspaces.projectId, args.sourceId),
					),
				),
		]);
	const userId = args.userId;
	if (sourceEnvironments.length) await args.checkEnvironmentAccess();
	if (
		sourceAutomations.some((row) => row.ownerId !== userId) ||
		sourceEnvironments.some(
			(row) => row.scope === "personal" && row.ownerId !== userId,
		) ||
		sourceWorkspaces.some((row) => row.ownerId !== userId)
	) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Some project references belong to another user",
		});
	}
	const targetMainHosts = await tx
		.select({ hostId: v2Workspaces.hostId })
		.from(v2Workspaces)
		.where(
			and(
				eq(v2Workspaces.organizationId, organizationId),
				eq(v2Workspaces.projectId, args.targetId),
				eq(v2Workspaces.type, "main"),
			),
		);
	if (
		sourceWorkspaces.some(
			(row) =>
				row.type === "main" &&
				targetMainHosts.some((target) => target.hostId === row.hostId),
		)
	)
		throw new TRPCError({
			code: "CONFLICT",
			message: "Both projects have a main workspace on the same host",
		});
	if (args.dryRun) return;
	if (sourceEnvironments.length) {
		await tx
			.insert(environmentProjects)
			.values(
				sourceEnvironments.map((row) => ({
					organizationId,
					environmentId: row.environmentId,
					projectId: args.targetId,
				})),
			)
			.onConflictDoNothing();
		await tx.delete(environmentProjects).where(
			and(
				eq(environmentProjects.organizationId, organizationId),
				eq(environmentProjects.projectId, args.sourceId),
				inArray(
					environmentProjects.environmentId,
					sourceEnvironments.map((row) => row.environmentId),
				),
			),
		);
	}
	await tx
		.update(automations)
		.set({ v2ProjectId: args.targetId })
		.where(
			and(
				eq(automations.organizationId, organizationId),
				eq(automations.v2ProjectId, args.sourceId),
				eq(automations.ownerUserId, userId),
			),
		);
	await tx
		.update(v2Workspaces)
		.set({ projectId: args.targetId })
		.where(
			and(
				eq(v2Workspaces.organizationId, organizationId),
				eq(v2Workspaces.projectId, args.sourceId),
				eq(v2Workspaces.createdByUserId, userId),
			),
		);
}
