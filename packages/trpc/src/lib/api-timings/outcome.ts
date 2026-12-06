import type { TRPC_ERROR_CODE_KEY } from "@trpc/server";
import type { ApiTiming, ApiTimingOutcome } from "./recorder";

const OUTCOME_OF_CODE: Record<TRPC_ERROR_CODE_KEY, ApiTimingOutcome> = {
	NOT_FOUND: "ok",
	UNAUTHORIZED: "ok",
	PARSE_ERROR: "client_error",
	BAD_REQUEST: "client_error",
	PAYMENT_REQUIRED: "client_error",
	FORBIDDEN: "client_error",
	METHOD_NOT_SUPPORTED: "client_error",
	TIMEOUT: "client_error",
	CONFLICT: "client_error",
	PRECONDITION_FAILED: "client_error",
	PAYLOAD_TOO_LARGE: "client_error",
	UNSUPPORTED_MEDIA_TYPE: "client_error",
	UNPROCESSABLE_CONTENT: "client_error",
	PRECONDITION_REQUIRED: "client_error",
	TOO_MANY_REQUESTS: "client_error",
	CLIENT_CLOSED_REQUEST: "client_error",
	INTERNAL_SERVER_ERROR: "server_error",
	NOT_IMPLEMENTED: "server_error",
	BAD_GATEWAY: "server_error",
	SERVICE_UNAVAILABLE: "server_error",
	GATEWAY_TIMEOUT: "server_error",
};

function outcomeOfTrpcError(error: unknown): ApiTimingOutcome | null {
	if (!(error instanceof Error) || error.name !== "TRPCError") return null;
	const code = (error as { code?: unknown }).code;
	return typeof code === "string" && Object.hasOwn(OUTCOME_OF_CODE, code)
		? OUTCOME_OF_CODE[code as TRPC_ERROR_CODE_KEY]
		: null;
}

export function outcomeOfError(error: unknown): ApiTimingOutcome {
	return outcomeOfTrpcError(error) ?? "server_error";
}

export function outcomeOfToolError(error: unknown): ApiTimingOutcome {
	return outcomeOfTrpcError(error) ?? "client_error";
}

type CallResult = { ok: true } | { ok: false; error: unknown };

export async function timeCall<Result extends CallResult>(
	call: Pick<ApiTiming, "kind" | "path"> & { run: () => Promise<Result> },
	record: (timing: ApiTiming) => void,
	now: () => number = () => performance.now(),
): Promise<Result> {
	const startedAt = now();
	const finish = (outcome: ApiTimingOutcome) =>
		record({
			kind: call.kind,
			path: call.path,
			outcome,
			durationMs: now() - startedAt,
		});
	let result: Result;
	try {
		result = await call.run();
	} catch (error) {
		finish(outcomeOfError(error));
		throw error;
	}
	finish(result.ok ? "ok" : outcomeOfError(result.error));
	return result;
}
