import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TRPCLink } from "@trpc/client";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { type ReactNode, useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export type StoryCloudAnswer = (input: unknown) => unknown;

export type StoryCloudAnswers = Record<string, StoryCloudAnswer>;

function answeringLink(answers: StoryCloudAnswers): TRPCLink<AppRouter> {
	return () =>
		({ op }) =>
			observable((observer) => {
				const answer = answers[op.path];
				if (!answer) return;
				try {
					observer.next({ result: { type: "data", data: answer(op.input) } });
					observer.complete();
				} catch (error) {
					observer.error(TRPCClientError.from(error as Error));
				}
			});
}

interface StoryCloudTrpcProviderProps {
	answers: StoryCloudAnswers;
	children: ReactNode;
}

export function StoryCloudTrpcProvider({
	answers,
	children,
}: StoryCloudTrpcProviderProps) {
	const [queryClient] = useState(
		() => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
	);
	const [client] = useState(() =>
		cloudTrpc.createClient({ links: [answeringLink(answers)] }),
	);
	return (
		<QueryClientProvider client={queryClient}>
			<cloudTrpc.Provider client={client} queryClient={queryClient}>
				{children}
			</cloudTrpc.Provider>
		</QueryClientProvider>
	);
}
