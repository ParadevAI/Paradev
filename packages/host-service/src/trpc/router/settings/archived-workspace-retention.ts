import { z } from "zod";
import type { HostDb } from "../../../db";
import { hostSettings } from "../../../db/schema";
import {
	ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS,
	ARCHIVED_WORKSPACE_RETENTION_OPTIONS,
	legacyRetentionDays,
	listArchiveDefaults,
	listSkippedArchives,
	readStoredRetention,
	retentionHoursToStoredValue,
	storedValueToRetentionHours,
} from "../../../runtime/archived-workspace-cleanup";
import { protectedProcedure, router } from "../../index";
import { getHostWorktreeBaseDir } from "./worktree-location";

const HOST_SETTINGS_ID = 1;

const retentionDays = z.literal(ARCHIVED_WORKSPACE_RETENTION_OPTIONS);
const retentionHours = z.literal(ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS);

/** `hours` is new; a client that only reads `days` sees 0, 3 or 7. */
function readRetention(db: HostDb) {
	const stored = readStoredRetention(db);
	const hours = storedValueToRetentionHours(stored);
	const overrides =
		stored == null
			? listArchiveDefaults(db).filter((row) => row.hours !== hours)
			: [];
	const skipped = listSkippedArchives(db);
	return {
		days: legacyRetentionDays(hours),
		hours,
		overrides,
		...(skipped?.length ? { skipped } : {}),
	};
}

export const archivedWorkspaceRetentionRouter = router({
	get: protectedProcedure.query(({ ctx }) => readRetention(ctx.db)),

	set: protectedProcedure
		.input(
			z.union([
				z.object({ days: retentionDays, hours: z.never().optional() }),
				z.object({ hours: retentionHours, days: z.never().optional() }),
			]),
		)
		.mutation(({ ctx, input }) => {
			const stored = input.days ?? retentionHoursToStoredValue(input.hours);
			// Creates the row with the v1 worktree location when there is none.
			getHostWorktreeBaseDir(ctx);
			ctx.db
				.insert(hostSettings)
				.values({
					id: HOST_SETTINGS_ID,
					archivedWorkspaceRetentionDays: stored,
				})
				.onConflictDoUpdate({
					target: hostSettings.id,
					set: { archivedWorkspaceRetentionDays: stored },
				})
				.run();
			return readRetention(ctx.db);
		}),
});
