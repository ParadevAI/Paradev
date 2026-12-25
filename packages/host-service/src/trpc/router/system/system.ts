import { getHostId } from "@superset/shared/host-info";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { type SelfUpdateStatus, updateStatus } from "../../../self-update";
import { protectedProcedure, router } from "../../index";

export const systemRouter = router({
	updateStatus: protectedProcedure.query(() => updateStatus()),

	update: protectedProcedure
		.input(
			z.object({
				version: z
					.string()
					.regex(/^\d+\.\d+\.\d+$/, "Expected a plain semver like 1.27.0")
					.optional(),
				force: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx }): Promise<SelfUpdateStatus> => {
			if (!ctx.userId)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "An authenticated host owner is required to update",
				});
			const access = await ctx.api.host.authorizeUpdate.query(
				{
					organizationId: ctx.organizationId,
					machineId: getHostId(),
					userId: ctx.userId,
				},
				{ signal: AbortSignal.timeout(10_000) },
			);
			if (!access.allowed)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Only a host owner can update this host",
				});
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message:
					"Host self-update is disabled. Reinstall the standalone CLI on the host or update it through its package manager.",
			});
		}),
});
