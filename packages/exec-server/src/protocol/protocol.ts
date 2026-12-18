import { z } from "zod";

export const PROTOCOL_VERSION = "exec/v1";
export const MAX_WAIT_MS = 20_000;
export const MAX_READ_BYTES = 25 * 1024 * 1024;
export const MAX_REQUEST_BYTES = 40 * 1024 * 1024;
export const MAX_CHUNK_BYTES = 256 * 1024;
export const MAX_RESPONSE_BYTES =
	Math.ceil(MAX_READ_BYTES / 3) * 4 + 1024 * 1024;
export const MAX_RUNTIME_MS = 24 * 60 * 60 * 1000;
export const FEATURES = ["env", "notify", "list"] as const;

export const patternSchema = z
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

export const processStatusSchema = z.enum([
	"running",
	"done",
	"failed",
	"killed",
	"timed_out",
	"lost",
]);

const sessionId = z.string().min(1).max(100);
const processId = z
	.string()
	.min(1)
	.max(100)
	.regex(/^[A-Za-z0-9_-]+$/);
const path = z.string().min(1);

export const initializeParams = z.object({ sessionId });
export const initializeResult = z.object({
	version: z.literal(PROTOCOL_VERSION),
	cwd: z.string(),
	homeDir: z.string(),
	platform: z.string(),
	shell: z.string(),
	features: z.array(z.enum(FEATURES)),
});

export const processStartParams = z.object({
	processId: processId.optional(),
	callId: z.string().min(1).max(200),
	sessionId,
	command: z.string().min(1).max(100_000),
	description: z.string().max(500).optional(),
	maxRuntimeMs: z.number().int().positive().max(MAX_RUNTIME_MS).optional(),
	env: z.record(z.string(), z.string()).optional(),
	notify: z
		.object({
			exit: z.boolean().optional(),
			linePattern: patternSchema.optional(),
		})
		.optional(),
});
export const processStartResult = z.object({
	processId,
	status: processStatusSchema,
	pid: z.number().int().nullable(),
});

export const processReadParams = z.object({
	sessionId,
	processId,
	fromOffset: z.number().int().min(0),
	waitMs: z.number().int().min(0).max(MAX_WAIT_MS),
	pattern: patternSchema.optional(),
});
export const processReadResult = z.object({
	status: processStatusSchema,
	chunk: z.string(),
	nextOffset: z.number().int().min(0),
	exitCode: z.number().int().nullable(),
	matched: z.boolean(),
});

export const processTerminateParams = z.object({ sessionId, processId });
export const processTerminateResult = z.object({
	status: processStatusSchema,
});

export const processListParams = z.object({
	sessionId: sessionId.optional(),
	status: z.enum(["running", "all"]).optional(),
});
export const processListResult = z.object({
	processes: z.array(
		z.object({
			processId,
			sessionId: z.string(),
			status: processStatusSchema,
			startedAt: z.string(),
			endedAt: z.string().nullable(),
			exitCode: z.number().int().nullable(),
		}),
	),
});

export const processExitedEvent = z.object({
	processId,
	sessionId: z.string(),
	status: processStatusSchema,
	exitCode: z.number().int().nullable(),
});
/** The most lines one `process/matched` event carries; later matches in its window are only in the job's log. */
export const MAX_MATCHED_LINES = 20;

export const processMatchedEvent = z.object({
	processId,
	sessionId: z.string(),
	lines: z.array(z.string()).min(1),
});

export const fsReadFileParams = z.object({
	path,
	maxBytes: z.number().int().positive().max(MAX_READ_BYTES).optional(),
});
export const fsReadFileResult = z.object({
	base64: z.string(),
	size: z.number().int().min(0),
});

export const fsWriteFileParams = z.object({
	path,
	base64: z.string(),
	createParents: z.boolean().optional(),
});
export const fsWriteFileResult = z.object({ size: z.number().int().min(0) });

export const fsGetMetadataParams = z.object({ path });
export const fsGetMetadataResult = z.discriminatedUnion("exists", [
	z.object({ exists: z.literal(false) }),
	z.object({
		exists: z.literal(true),
		isFile: z.boolean(),
		isDirectory: z.boolean(),
		size: z.number().min(0),
		mtimeMs: z.number(),
	}),
]);

export const fsReadDirectoryParams = z.object({ path });
export const fsReadDirectoryResult = z.array(
	z.object({ name: z.string(), isDirectory: z.boolean() }),
);

export const fsCreateDirectoryParams = z.object({ path });
export const fsCreateDirectoryResult = z.object({ ok: z.literal(true) });

export const errorCodeSchema = z.enum([
	"BAD_REQUEST",
	"UNAUTHORIZED",
	"FORBIDDEN",
	"NOT_FOUND",
	"METHOD_NOT_FOUND",
	"PAYLOAD_TOO_LARGE",
	"PRECONDITION_FAILED",
	"INTERNAL",
]);
export const errorResponse = z.object({
	error: z.object({ code: errorCodeSchema, message: z.string() }),
});

export const methods = {
	initialize: { params: initializeParams, result: initializeResult },
	"process/start": { params: processStartParams, result: processStartResult },
	"process/read": { params: processReadParams, result: processReadResult },
	"process/terminate": {
		params: processTerminateParams,
		result: processTerminateResult,
	},
	"process/list": { params: processListParams, result: processListResult },
	"fs/readFile": { params: fsReadFileParams, result: fsReadFileResult },
	"fs/writeFile": { params: fsWriteFileParams, result: fsWriteFileResult },
	"fs/getMetadata": {
		params: fsGetMetadataParams,
		result: fsGetMetadataResult,
	},
	"fs/readDirectory": {
		params: fsReadDirectoryParams,
		result: fsReadDirectoryResult,
	},
	"fs/createDirectory": {
		params: fsCreateDirectoryParams,
		result: fsCreateDirectoryResult,
	},
} as const;

export const events = {
	"process/exited": processExitedEvent,
	"process/matched": processMatchedEvent,
} as const;

export type ExecMethod = keyof typeof methods;
export type ExecParams<M extends ExecMethod> = z.infer<
	(typeof methods)[M]["params"]
>;
export type ExecResult<M extends ExecMethod> = z.infer<
	(typeof methods)[M]["result"]
>;
export type ExecEvent = keyof typeof events;
export type ProcessExited = z.infer<typeof processExitedEvent>;
export type ProcessMatched = z.infer<typeof processMatchedEvent>;
export type ProcessStatus = z.infer<typeof processStatusSchema>;
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export function isExecMethod(name: string): name is ExecMethod {
	return Object.hasOwn(methods, name);
}
