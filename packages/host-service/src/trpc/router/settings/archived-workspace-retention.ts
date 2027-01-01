import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { HostDb } from "../../../db";
import { userArchiveRetention } from "../../../db/schema";
import {
	ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS,
	ARCHIVED_WORKSPACE_RETENTION_OPTIONS,
	legacyRetentionDays,
	legacyRetentionFloor,
	listArchiveDefaults,
	listSkippedArchives,
	readStoredRetention,
} from "../../../runtime/archived-workspace-cleanup";
import { protectedProcedure, router } from "../../index";

const retentionDays = z.literal(ARCHIVED_WORKSPACE_RETENTION_OPTIONS);
const retentionHours = z.literal(ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS);

function requireUser(userId: string | undefined) {
	if (!userId)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "A user identity is required to manage archive retention",
		});
	return userId;
}

function readRetention(db: HostDb, userId: string) {
	const stored = readStoredRetention(db, userId);
	const hours =
		ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS.find(
			(value) => value === stored,
		) ?? legacyRetentionFloor(db);
	const overrides =
		stored == null
			? listArchiveDefaults(db, userId)
					.filter((row) => row.hours !== hours)
					.map(({ id, archivedAt, hours }) => ({ id, archivedAt, hours }))
			: [];
	const skipped = listSkippedArchives(db, userId);
	return {
		userId,
		days: legacyRetentionDays(hours),
		hours,
		overrides,
		...(skipped?.length ? { skipped } : {}),
	};
}

function saveRetention(db: HostDb, userId: string, hours: number) {
	db.insert(userArchiveRetention)
		.values({ userId, hours })
		.onConflictDoUpdate({
			target: userArchiveRetention.userId,
			set: { hours },
		})
		.run();
	return readRetention(db, userId);
}

export const archivedWorkspaceRetentionRouter = router({
	get: protectedProcedure.query(({ ctx }) =>
		readRetention(ctx.db, requireUser(ctx.userId)),
	),

	set: protectedProcedure
		.input(
			z.union([
				z.object({ days: retentionDays, hours: z.never().optional() }),
				z.object({ hours: retentionHours, days: z.never().optional() }),
			]),
		)
		.mutation(({ ctx, input }) =>
			saveRetention(
				ctx.db,
				requireUser(ctx.userId),
				input.hours ?? input.days * 24,
			),
		),

	// Legacy hosts strip unknown fields on set and would apply a personal save to everyone.
	setPersonal: protectedProcedure
		.input(z.object({ hours: retentionHours, expectedUserId: z.string() }))
		.mutation(({ ctx, input }) => {
			const userId = requireUser(ctx.userId);
			if (input.expectedUserId !== userId)
				throw new TRPCError({
					code: "FORBIDDEN",
					message:
						"The signed-in user changed. Review your retention setting again.",
				});
			return saveRetention(ctx.db, userId, input.hours);
		}),
});
