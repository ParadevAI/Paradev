import type { AppRouter as HostServiceRouter } from "@superset/host-service/router";
import type { AppRouter } from "@superset/trpc";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import type { AnyRouter } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import type { ApiClient, HostClient } from "./context";

export type ProcedureCall = (
	path: string,
	type: "query" | "mutation",
	input: unknown,
) => Promise<unknown>;

/** A typed tRPC client over any transport that can run a procedure by its path. */
export function createProcedureClient<Router extends AnyRouter>(
	call: ProcedureCall,
) {
	const link: TRPCLink<Router> =
		() =>
		({ op }) =>
			observable((observer) => {
				if (op.type === "subscription") {
					observer.error(
						TRPCClientError.from(new Error("Subscriptions are not supported")),
					);
					return;
				}
				call(op.path, op.type, op.input).then(
					(data) => {
						observer.next({ result: { type: "data", data } });
						observer.complete();
					},
					(error: unknown) => observer.error(toClientError(error)),
				);
			});
	return createTRPCClient<Router>({ links: [link] });
}

export function createApiClient(call: ProcedureCall): ApiClient {
	return createProcedureClient<AppRouter>(call);
}

export function createHostClient(call: ProcedureCall): HostClient {
	return createProcedureClient<HostServiceRouter>(call);
}

/** Keeps the tRPC code of a server `TRPCError` or a host error, which `TRPCClientError.from` drops. */
function toClientError(error: unknown): TRPCClientError<AnyRouter> {
	if (error instanceof TRPCClientError) return error;
	const cause = error instanceof Error ? error : new Error(String(error));
	const code = procedureErrorCode(cause);
	if (!code) return TRPCClientError.from(cause);
	return new TRPCClientError(cause.message, {
		cause,
		result: { error: { message: cause.message, code: -32603, data: { code } } },
	} as ConstructorParameters<typeof TRPCClientError>[1]);
}

function procedureErrorCode(error: Error): string | undefined {
	const { code, data } = error as {
		code?: unknown;
		data?: { code?: unknown } | null;
	};
	if (typeof data?.code === "string") return data.code;
	return error.name === "TRPCError" && typeof code === "string"
		? code
		: undefined;
}
