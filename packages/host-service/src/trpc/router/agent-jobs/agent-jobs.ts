import { homedir } from "node:os";
import {
	type AgentJobRunner,
	createDirectoryAt,
	ExecError,
	getMetadataAt,
	MAX_READ_BYTES,
	processStartParams,
	readDirectoryAt,
	readFileAt,
	writeFileAt,
} from "@superset/exec-server";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { WorkspaceNotFoundError } from "../../../runtime/filesystem/filesystem";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, router } from "../../index";

const MAX_WAIT_MS = 20_000;

function runnerOf(ctx: HostServiceContext): AgentJobRunner {
	const runner = ctx.runtime.agentJobs;
	if (!runner) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Agent jobs are not available on this host.",
		});
	}
	return runner;
}

function workspaceRoot(ctx: HostServiceContext, workspaceId: string): string {
	try {
		return ctx.runtime.filesystem.resolveWorkspaceRoot(workspaceId);
	} catch (error) {
		if (error instanceof WorkspaceNotFoundError) {
			throw new TRPCError({ code: "NOT_FOUND", message: error.message });
		}
		throw error;
	}
}

async function asTrpc<T>(fn: () => Promise<T> | T): Promise<T> {
	try {
		return await fn();
	} catch (error) {
		if (error instanceof ExecError && error.code !== "INTERNAL") {
			const code = error.code === "METHOD_NOT_FOUND" ? "NOT_FOUND" : error.code;
			throw new TRPCError({ code, message: error.message });
		}
		throw error;
	}
}

const patternSchema = z
	.string()
	.max(1_000)
	.refine((value) => {
		try {
			new RegExp(value, "m");
			return true;
		} catch {
			return false;
		}
	}, "Invalid regular expression");

export const agentJobsRouter = router({
	context: protectedProcedure
		.input(z.object({ workspaceId: z.string().min(1) }))
		.mutation(({ ctx, input }) => ({
			cwd: workspaceRoot(ctx, input.workspaceId),
			homeDir: homedir(),
			platform: process.platform,
			shell: "bash",
		})),

	exec: protectedProcedure
		.input(
			z.object({
				callId: z.string().min(1).max(200),
				sessionId: z.string().min(1).max(100),
				workspaceId: z.string().min(1),
				command: z.string().min(1).max(100_000),
				description: z.string().max(500).optional(),
				maxRuntimeMs: z
					.number()
					.int()
					.positive()
					.max(24 * 60 * 60 * 1000)
					.optional(),
				env: processStartParams.shape.env,
				notify: processStartParams.shape.notify,
			}),
		)
		.mutation(({ ctx, input }) => {
			const meta = runnerOf(ctx).start({
				...input,
				cwd: workspaceRoot(ctx, input.workspaceId),
			});
			return {
				jobId: meta.jobId,
				status: meta.status,
				pid: meta.pid,
				logPath: meta.logPath,
			};
		}),

	output: protectedProcedure
		.input(
			z.object({
				sessionId: z.string().min(1).max(100),
				jobId: z.string().min(1).max(100),
				fromOffset: z.number().int().min(0),
				waitMs: z.number().int().min(0).max(MAX_WAIT_MS),
				pattern: patternSchema.optional(),
			}),
		)
		.mutation(({ ctx, input }) => asTrpc(() => runnerOf(ctx).output(input))),

	kill: protectedProcedure
		.input(z.object({ sessionId: z.string().min(1), jobId: z.string().min(1) }))
		.mutation(({ ctx, input }) =>
			asTrpc(() => {
				const runner = runnerOf(ctx);
				runner.kill(input.sessionId, input.jobId);
				return { status: runner.get(input.sessionId, input.jobId).status };
			}),
		),

	readFile: protectedProcedure
		.input(
			z.object({
				path: z.string().min(1),
				maxBytes: z.number().int().positive().max(MAX_READ_BYTES).optional(),
			}),
		)
		.mutation(({ input }) => asTrpc(() => readFileAt(input))),

	writeFile: protectedProcedure
		.input(
			z.object({
				path: z.string().min(1),
				base64: z.string(),
				createParents: z.boolean().default(true),
			}),
		)
		.mutation(({ input }) => asTrpc(() => writeFileAt(input))),

	mkdir: protectedProcedure
		.input(z.object({ path: z.string().min(1) }))
		.mutation(({ input }) => asTrpc(() => createDirectoryAt(input))),

	stat: protectedProcedure
		.input(z.object({ path: z.string().min(1) }))
		.mutation(({ input }) => asTrpc(() => getMetadataAt(input))),

	readdir: protectedProcedure
		.input(z.object({ path: z.string().min(1) }))
		.mutation(({ input }) => asTrpc(() => readDirectoryAt(input))),
});
