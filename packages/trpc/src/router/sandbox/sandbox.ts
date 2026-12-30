import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod";
import { logControl } from "../../lib/control-log";
import { keepaliveWindowMs, topUpSandboxSession } from "../../lib/sandbox";
import { sandboxProcedure } from "../../trpc";
import { recordSandboxAwake } from "../cloud-workspace/sandbox-expiry";

/** What a cloud workspace's box asks of the API about itself. */
export const sandboxRouter = {
	/** The box's agent is active: extend its running session past its next ping. */
	keepalive: sandboxProcedure
		.input(
			z
				.object({
					pingsEveryMs: z.number().int().positive().optional(),
					busy: z.array(z.string().max(32)).max(8).optional(),
				})
				.optional(),
		)
		.mutation(async ({ ctx, input }) => {
			const workspace = ctx.sandboxWorkspace;
			if (isLiveCloudWorkspaceStatus(workspace.status)) {
				const session = await topUpSandboxSession(
					workspace.providerSandboxId,
					keepaliveWindowMs(input?.pingsEveryMs),
				);
				if (session) {
					await recordSandboxAwake(workspace.id, session);
				}
				logControl(
					"workspace.kept_awake",
					{
						cloudWorkspaceId: workspace.id,
						organizationId: workspace.organizationId,
					},
					{
						...(input?.busy && { "keepalive.busy": input.busy.join(",") }),
						"session.running": session !== null,
					},
				);
			}
			return { success: true };
		}),
} satisfies TRPCRouterRecord;
