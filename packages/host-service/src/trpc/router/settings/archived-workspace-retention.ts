import { z } from "zod";
import { hostSettings } from "../../../db/schema";
import {
	ARCHIVED_WORKSPACE_RETENTION_OPTIONS,
	getArchivedWorkspaceRetentionDays,
} from "../../../runtime/archived-workspace-cleanup";
import { protectedProcedure, router } from "../../index";
import { getHostWorktreeBaseDir } from "./worktree-location";

const HOST_SETTINGS_ID = 1;

const retentionDays = z.union(
	ARCHIVED_WORKSPACE_RETENTION_OPTIONS.map((days) => z.literal(days)) as [
		z.ZodLiteral<0>,
		z.ZodLiteral<1>,
		z.ZodLiteral<3>,
		z.ZodLiteral<7>,
	],
);

export const archivedWorkspaceRetentionRouter = router({
	get: protectedProcedure.query(({ ctx }) => ({
		days: getArchivedWorkspaceRetentionDays(ctx.db),
	})),

	set: protectedProcedure
		.input(z.object({ days: retentionDays }))
		.mutation(({ ctx, input }) => {
			// Creates the row with the v1 worktree location when there is none.
			getHostWorktreeBaseDir(ctx);
			ctx.db
				.insert(hostSettings)
				.values({
					id: HOST_SETTINGS_ID,
					archivedWorkspaceRetentionDays: input.days,
				})
				.onConflictDoUpdate({
					target: hostSettings.id,
					set: { archivedWorkspaceRetentionDays: input.days },
				})
				.run();
			return { days: getArchivedWorkspaceRetentionDays(ctx.db) };
		}),
});
