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
					(error: unknown) =>
						observer.error(
							TRPCClientError.from(
								error instanceof Error ? error : new Error(String(error)),
							),
						),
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
