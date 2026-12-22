import { CloudClientProvider } from "@superset/cloud-client";
import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { type ReactNode, useState } from "react";
import type { StoryTrpcAnswer } from "./story-context";

const context = createTRPCContext<AppRouter>();
export const { useTRPC, TRPCProvider } = context;
export type UseTRPC = typeof useTRPC;

export class StoryTrpcError extends Error {}

export function trpcError(message: string): StoryTrpcError {
	return new StoryTrpcError(message);
}

export const PENDING = Symbol("pending");

function storyLink(
	answers: Record<string, StoryTrpcAnswer>,
): TRPCLink<AppRouter> {
	return () =>
		({ op }) =>
			observable((observer) => {
				if (!(op.path in answers)) return;
				const answer = answers[op.path];
				const respond = (value: unknown) => {
					if (value === PENDING) return;
					if (value instanceof Error) {
						observer.error(TRPCClientError.from(value));
						return;
					}
					observer.next({ result: { type: "data", data: value } });
					observer.complete();
				};
				const value = typeof answer === "function" ? answer(op.input) : answer;
				if (value instanceof Promise) value.then(respond);
				else respond(value);
			});
}

export function StoryTRPCProvider({
	answers,
	children,
}: {
	answers: Record<string, StoryTrpcAnswer>;
	children: ReactNode;
}) {
	const [queryClient] = useState(
		() =>
			new QueryClient({
				defaultOptions: {
					queries: { retry: false, staleTime: Number.POSITIVE_INFINITY },
					mutations: { retry: false },
				},
			}),
	);
	const [trpcClient] = useState(() =>
		createTRPCClient<AppRouter>({ links: [storyLink(answers)] }),
	);
	return (
		<QueryClientProvider client={queryClient}>
			<TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
				<CloudClientProvider client={trpcClient}>
					{children}
				</CloudClientProvider>
			</TRPCProvider>
		</QueryClientProvider>
	);
}

export function TRPCReactProvider({ children }: { children: ReactNode }) {
	return <StoryTRPCProvider answers={{}}>{children}</StoryTRPCProvider>;
}
