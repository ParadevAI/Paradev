import type { QueryClient } from "@tanstack/react-query";

const STALE_MS = 60_000;
const CAPABILITY_TIMEOUT_MS = 3_000;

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

/** A host that does not answer in time keeps the chat, which waits for it to come back. */
export async function hostChatsWith(
	presetId: string,
	askHost: AskHostChatSupport,
	timeoutMs = CAPABILITY_TIMEOUT_MS,
): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<boolean>((resolve) => {
		timer = setTimeout(() => resolve(true), timeoutMs);
	});
	try {
		return await Promise.race([
			askHost(presetId)
				.then(({ supported }) => supported)
				.catch(() => true),
			timeout,
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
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
