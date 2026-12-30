import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { answeringLink } from "../answeringLink";

export type StoryCloudAnswer = (input: unknown) => unknown;

export type StoryCloudAnswers = Record<string, StoryCloudAnswer>;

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
