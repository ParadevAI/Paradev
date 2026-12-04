import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { type ReactNode, useState } from "react";
import { cloudTrpc } from "../src/renderer/lib/cloud-trpc";

export type CloudTrpcMocks = Record<string, (input: unknown) => unknown>;

function mockLink(mocks: CloudTrpcMocks): TRPCLink<AppRouter> {
	return () =>
		({ op }) =>
			observable((observer) => {
				const handler = mocks[op.path];
				if (!handler) {
					observer.error(
						TRPCClientError.from(new Error(`No story mock for ${op.path}`)),
					);
					return;
				}
				Promise.resolve(handler(op.input)).then(
					(data) => {
						observer.next({ result: { type: "data", data } });
						observer.complete();
					},
					(error: Error) => observer.error(TRPCClientError.from(error)),
				);
			});
}

export function MockCloudTrpcProvider({
	mocks,
	children,
}: {
	mocks: CloudTrpcMocks;
	children: ReactNode;
}) {
	const [queryClient] = useState(
		() => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
	);
	const [client] = useState(() =>
		cloudTrpc.createClient({ links: [mockLink(mocks)] }),
	);
	return (
		<cloudTrpc.Provider client={client} queryClient={queryClient}>
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		</cloudTrpc.Provider>
	);
}
