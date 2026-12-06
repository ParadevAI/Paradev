import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TRPCLink } from "@trpc/client";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "lib/trpc/routers";
import { type ReactNode, useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";

export type StoryElectronAnswer = (input: unknown) => unknown;

export type StoryElectronAnswers = Record<string, StoryElectronAnswer>;

function answeringLink(answers: StoryElectronAnswers): TRPCLink<AppRouter> {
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

interface StoryElectronTrpcProviderProps {
	answers: StoryElectronAnswers;
	children: ReactNode;
}

export function StoryElectronTrpcProvider({
	answers,
	children,
}: StoryElectronTrpcProviderProps) {
	const [queryClient] = useState(
		() => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
	);
	const [client] = useState(() =>
		electronTrpc.createClient({ links: [answeringLink(answers)] }),
	);
	return (
		<QueryClientProvider client={queryClient}>
			<electronTrpc.Provider client={client} queryClient={queryClient}>
				{children}
			</electronTrpc.Provider>
		</QueryClientProvider>
	);
}
