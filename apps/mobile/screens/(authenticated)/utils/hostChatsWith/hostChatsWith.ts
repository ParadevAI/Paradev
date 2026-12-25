import { acpStartModes } from "@superset/chat/core";
import type { QueryClient } from "@tanstack/react-query";

const STALE_MS = 60_000;
const CAPABILITY_TIMEOUT_MS = 3_000;

export type AskHostChatSupport = (
	agent: string,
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
	agent: string,
	askHost: AskHostChatSupport,
	timeoutMs = CAPABILITY_TIMEOUT_MS,
): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<boolean>((resolve) => {
		timer = setTimeout(() => resolve(true), timeoutMs);
	});
	try {
		return await Promise.race([
			askHost(agent)
				.then(({ supported }) => supported)
				.catch(() => true),
			timeout,
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
}

/** Remembered start mode for a preset when it is still one of the preset's chat modes. */
export function rememberedStartMode(
	presetId: string | null | undefined,
	modeByAgent: Record<string, string>,
): string | undefined {
	if (!presetId) return undefined;
	const saved = modeByAgent[presetId];
	if (!saved) return undefined;
	return acpStartModes(presetId)?.modes.some(({ id }) => id === saved)
		? saved
		: undefined;
}

/**
 * Terminal presets have no permission modes and skip approvals, so only an unset
 * or full-access mode can fall back to a terminal without widening permissions.
 */
export function canFallbackToTerminal(
	presetId: string,
	modeId: string | null | undefined,
): boolean {
	if (!modeId) return true;
	return Boolean(
		acpStartModes(presetId)?.modes.find(({ id }) => id === modeId)?.fullAccess,
	);
}

export function hostChatSupportQueryKey(hostUrl: string, agent: string) {
	return ["host-chat-support", hostUrl, agent] as const;
}

export function askHostChatSupport(
	queryClient: QueryClient,
	hostUrl: string,
	client: CapabilitiesClient,
): AskHostChatSupport {
	return (agent) =>
		queryClient.fetchQuery({
			queryKey: hostChatSupportQueryKey(hostUrl, agent),
			queryFn: () => client.sessions.capabilities.query({ agent }),
			staleTime: STALE_MS,
		});
}
