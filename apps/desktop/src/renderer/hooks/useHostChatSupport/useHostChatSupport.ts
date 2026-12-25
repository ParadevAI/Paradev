import { preCapabilitiesHostSupportsChat } from "@superset/shared/host-version";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { useWorkspaceClient, workspaceTrpc } from "@superset/workspace-client";
import { useCallback, useMemo } from "react";
import { useHostServiceInfo } from "renderer/hooks/host-service/useHostServiceInfo";

const STALE_MS = 60_000;

type AskHost = (presetId: string) => Promise<{ supported: boolean }>;

type CapabilityAnswer = {
	data?: { supported: boolean };
	error?: unknown;
};

/**
 * A host that does not answer keeps the chat, which waits for it to come back.
 * A host lacking `sessions.capabilities` only supports harnesses that predated
 * the endpoint.
 */
export async function hostChatsWith(
	presetId: string,
	askHost: AskHost,
	hostVersion?: string | null,
): Promise<boolean> {
	return askHost(presetId)
		.then(({ supported }) => supported)
		.catch((error: unknown) =>
			isMissingProcedureError(error)
				? preCapabilitiesHostSupportsChat(presetId, hostVersion)
				: true,
		);
}

/** The first candidate the workspace's host can run as a chat. */
export async function firstHostChatPreset(
	candidates: readonly string[],
	askHost: AskHost,
	hostVersion?: string | null,
): Promise<string | undefined> {
	for (const presetId of candidates) {
		if (await hostChatsWith(presetId, askHost, hostVersion)) return presetId;
	}
	return undefined;
}

/** Drops presets the host explicitly reports unsupported or lacks the capabilities endpoint for. */
export function filterHostChatPresets(
	presetIds: readonly string[],
	answers: readonly (CapabilityAnswer | undefined)[],
	hostVersion?: string | null,
): string[] {
	return presetIds.filter((presetId, index) => {
		const answer = answers[index];
		if (answer?.data?.supported === false) return false;
		if (answer?.error && isMissingProcedureError(answer.error)) {
			return preCapabilitiesHostSupportsChat(presetId, hostVersion);
		}
		return true;
	});
}

export function useAskHostChatSupport(): AskHost {
	const utils = workspaceTrpc.useUtils();
	const { hostUrl } = useWorkspaceClient();
	const { data: hostInfo } = useHostServiceInfo(hostUrl);
	const hostVersion = hostInfo?.version;
	return useCallback(
		(presetId) =>
			utils.sessions.capabilities
				.fetch({ agent: presetId }, { staleTime: STALE_MS })
				.catch((error: unknown) => {
					if (isMissingProcedureError(error)) {
						return {
							supported: preCapabilitiesHostSupportsChat(presetId, hostVersion),
						};
					}
					throw error;
				}),
		[utils, hostVersion],
	);
}

/** Drops the presets the workspace's host reports it cannot run as a chat. */
export function useHostChatPresets(presetIds: readonly string[]): string[] {
	const { hostUrl } = useWorkspaceClient();
	const { data: hostInfo } = useHostServiceInfo(hostUrl);
	const hostVersion = hostInfo?.version;
	const answers = workspaceTrpc.useQueries((t) =>
		presetIds.map((presetId) =>
			t.sessions.capabilities({ agent: presetId }, { staleTime: STALE_MS }),
		),
	);
	const kept = filterHostChatPresets(presetIds, answers, hostVersion).join(
		"\n",
	);
	return useMemo(() => {
		const allowed = new Set(kept ? kept.split("\n") : []);
		return presetIds.filter((presetId) => allowed.has(presetId));
	}, [presetIds, kept]);
}
