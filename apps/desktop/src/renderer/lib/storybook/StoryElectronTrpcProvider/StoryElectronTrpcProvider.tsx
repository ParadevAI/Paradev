import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { answeringLink } from "../answeringLink";

export type StoryElectronAnswer = (input: unknown) => unknown;

export type StoryElectronAnswers = Record<string, StoryElectronAnswer>;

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
