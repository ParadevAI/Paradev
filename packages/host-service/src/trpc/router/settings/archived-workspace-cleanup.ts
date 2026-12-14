import { z } from "zod";
import { hostSettings } from "../../../db/schema";
import { protectedProcedure, router } from "../../index";

export const archivedWorkspaceCleanupRouter = router({
	/** `retentionDays` is null when archived workspaces are kept until deleted. */
	get: protectedProcedure.query(({ ctx }) => {
		const row = ctx.db.select().from(hostSettings).get();
		return { retentionDays: row?.archivedWorkspaceRetentionDays ?? null };
	}),

	set: protectedProcedure
		.input(
			z.object({
				retentionDays: z.number().int().min(1).max(365).nullable(),
			}),
		)
		.mutation(({ ctx, input }) => {
			ctx.db
				.insert(hostSettings)
				.values({ id: 1, archivedWorkspaceRetentionDays: input.retentionDays })
				.onConflictDoUpdate({
					target: hostSettings.id,
					set: { archivedWorkspaceRetentionDays: input.retentionDays },
				})
				.run();
			return { success: true as const };
		}),
});
