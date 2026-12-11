import { z } from "zod";
import { hostSettings } from "../../../db/schema";
import { protectedProcedure, router } from "../../index";
import { getHostWorktreeBaseDir } from "./worktree-location";

const appearanceSchema = z.object({
	icon: z.enum([
		"cloud",
		"monitor",
		"laptop",
		"server",
		"cpu",
		"box",
		"prefix",
	]),
	color: z.string().regex(/^#[0-9a-f]{6}$/i),
});

export const hostAppearanceRouter = router({
	get: protectedProcedure.query(({ ctx }) => {
		const row = ctx.db
			.select({ icon: hostSettings.icon, color: hostSettings.iconColor })
			.from(hostSettings)
			.get();
		const result = appearanceSchema.safeParse(row);
		return result.success ? result.data : null;
	}),
	set: protectedProcedure.input(appearanceSchema).mutation(({ ctx, input }) => {
		getHostWorktreeBaseDir(ctx);
		ctx.db
			.insert(hostSettings)
			.values({ id: 1, icon: input.icon, iconColor: input.color })
			.onConflictDoUpdate({
				target: hostSettings.id,
				set: { icon: input.icon, iconColor: input.color },
			})
			.run();
		return input;
	}),
});
