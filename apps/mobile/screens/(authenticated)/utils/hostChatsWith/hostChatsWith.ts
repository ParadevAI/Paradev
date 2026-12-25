import type { QueryClient } from "@tanstack/react-query";

const STALE_MS = 60_000;

export type AskHostChatSupport = (
	presetId: string,
) => Promise<{ supported: boolean }>;

type CapabilitiesClient = {
	sessions: {
		capabilities: {
			query(input: { agent: string }): Promise<{ supported: boolean }>;
		};
	};
};

/** A host that does not answer keeps the chat, which waits for it to come back. */
export async function hostChatsWith(
	presetId: string,
	askHost: AskHostChatSupport,
): Promise<boolean> {
	return askHost(presetId)
		.then(({ supported }) => supported)
		.catch(() => true);
}

export function hostChatSupportQueryKey(hostUrl: string, presetId: string) {
	return ["host-chat-support", hostUrl, presetId] as const;
}

export function askHostChatSupport(
	queryClient: QueryClient,
	hostUrl: string,
	client: CapabilitiesClient,
): AskHostChatSupport {
	return (presetId) =>
		queryClient.fetchQuery({
			queryKey: hostChatSupportQueryKey(hostUrl, presetId),
			queryFn: () => client.sessions.capabilities.query({ agent: presetId }),
			staleTime: STALE_MS,
		});
}
