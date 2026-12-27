import { sandboxManagedEnvSchema } from "@superset/shared/sandbox/contract";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { readSandboxBoxResources } from "../../../runtime/box-resources";
import {
	hasManagedEnv,
	setManagedEnv,
} from "../../../runtime/sandbox-managed-env/sandbox-managed-env.ts";
import {
	getStartHookRunTerminalId,
	readPendingSandboxLaunch,
	readSandboxIdentity,
	runSandboxArchiveHook,
	runSandboxStartHook,
} from "../../../runtime/sandbox-self-seed";
import { protectedProcedure, router } from "../../index";

function sandboxOnly(): void {
	if (process.env.SUPERSET_HOST_RUN_MODE !== "sandbox") {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Only a cloud workspace sandbox has a managed environment",
		});
	}
}

function requireSandboxIdentity() {
	const identity = readSandboxIdentity();
	if (!identity) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "This host-service has no sandbox identity",
		});
	}
	return identity;
}

export const sandboxRouter = router({
	/**
	 * Replaces the managed environment. The control plane calls it after
	 * every boot with the full set (claim and wake) and with an empty set on
	 * release; the agent launched at boot waits for the first call.
	 */
	setEnvironment: protectedProcedure
		.input(sandboxManagedEnvSchema)
		.mutation(async ({ input }) => {
			sandboxOnly();
			await setManagedEnv(input.variables);
			return { count: Object.keys(input.variables).length };
		}),

	status: protectedProcedure.query(() => {
		sandboxOnly();
		return {
			/** Whether the control plane has pushed the managed environment this process. */
			environmentPushed: hasManagedEnv(),
			runTerminalId: getStartHookRunTerminalId(),
		};
	}),

	resources: protectedProcedure.query(() => {
		if (process.env.SUPERSET_HOST_RUN_MODE !== "sandbox") return null;
		return readSandboxBoxResources();
	}),

	/**
	 * The agent this box will launch at boot, while it has not started yet.
	 * Lets a client that did not create the workspace open the same waiting
	 * pane the creator did.
	 */
	pendingLaunch: protectedProcedure
		.input(z.object({ workspaceId: z.string() }))
		.query(({ input }) => readPendingSandboxLaunch(input.workspaceId)),

	/**
	 * Runs the repository's `start` hook with the managed environment. The
	 * boot runner calls it once host-service answers, the environment has
	 * been pushed and the checkout is in, so every boot-time action is
	 * sequenced from one place and reads in one log.
	 */
	runStartHook: protectedProcedure
		.input(z.object({ force: z.boolean().optional() }).optional())
		.mutation(async ({ ctx, input }) => {
			sandboxOnly();
			return await runSandboxStartHook(ctx, requireSandboxIdentity(), {
				force: input?.force,
			});
		}),

	/**
	 * Runs the repository's cloud `[archive]` commands. The control plane
	 * calls it when an archived workspace's box is about to stop; it never
	 * throws for a failing script, so the stop always goes ahead.
	 */
	runArchiveHook: protectedProcedure.mutation(async () => {
		sandboxOnly();
		return await runSandboxArchiveHook(requireSandboxIdentity());
	}),
});
