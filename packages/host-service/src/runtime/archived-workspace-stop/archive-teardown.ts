import { isLocalCheckoutWorkspace } from "../../trpc/router/workspace-cleanup/is-local-checkout-workspace";
import type { HostServiceContext } from "../../types";
import { runTeardown } from "../teardown";
import { resolveTeardownCommand } from "../teardown/teardown";

/**
 * The teardown delete would run for this workspace, or null. A workspace on
 * the project's own checkout has none: its teardown would stop services the
 * other workspaces there use.
 */
export async function resolveArchiveTeardown(
	ctx: HostServiceContext,
	workspaceId: string,
): Promise<(() => Promise<boolean>) | null> {
	const { local, project, sharesProjectCheckout } =
		await isLocalCheckoutWorkspace(ctx, workspaceId);
	if (!local || !project || sharesProjectCheckout) return null;
	const target = {
		repoPath: project.repoPath,
		projectId: project.id,
		worktreePath: local.worktreePath,
	};
	if (!resolveTeardownCommand(target)) return null;
	return async () => {
		const result = await runTeardown({ db: ctx.db, workspaceId, ...target });
		if (result.status !== "failed") return true;
		console.warn("[archived-workspace-stop] teardown failed", {
			workspaceId,
			exitCode: result.exitCode,
			timedOut: result.timedOut,
		});
		return false;
	};
}
