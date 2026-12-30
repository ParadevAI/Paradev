import { db, dbWs } from "@superset/db/client";
import { pushDevices } from "@superset/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { and, eq, ne, or } from "drizzle-orm";
import { z } from "zod";
import { personProcedure } from "../../trpc";

const MAX_FOLLOWED_WORKSPACES = 200;

/** The phones that get a push when an agent in a cloud workspace wants its user. */
export const pushRouter = {
	registerDevice: personProcedure
		.input(
			z.object({
				deviceId: z.string().uuid(),
				token: z.string().regex(/^Expo(nent)?PushToken\[[^\]]+\]$/),
				locale: z.string().min(1).max(35),
				followedWorkspaceIds: z
					.array(z.string().uuid())
					.max(MAX_FOLLOWED_WORKSPACES),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const { deviceId, ...device } = input;
			await dbWs.transaction(async (tx) => {
				// The phone's last account, or its install before this one.
				await tx
					.delete(pushDevices)
					.where(
						and(
							eq(pushDevices.token, device.token),
							or(
								ne(pushDevices.userId, userId),
								ne(pushDevices.deviceId, deviceId),
							),
						),
					);
				await tx
					.insert(pushDevices)
					.values({ userId, deviceId, ...device })
					.onConflictDoUpdate({
						target: [pushDevices.userId, pushDevices.deviceId],
						set: { ...device, updatedAt: new Date() },
					});
			});
			return { registered: true };
		}),

	unregisterDevice: personProcedure
		.input(z.object({ deviceId: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			await db
				.delete(pushDevices)
				.where(
					and(
						eq(pushDevices.userId, ctx.session.user.id),
						eq(pushDevices.deviceId, input.deviceId),
					),
				);
			return { registered: false };
		}),
} satisfies TRPCRouterRecord;
