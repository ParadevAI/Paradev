import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { workspaceTrpc } from "@superset/workspace-client";
import { useCallback, useMemo } from "react";

const STALE_MS = 60_000;

type AskHost = (presetId: string) => Promise<{ supported: boolean }>;

function requiresNewerHost(presetId: string, error: unknown): boolean {
	return presetId === "grok" && isMissingProcedureError(error);
}

/** A host that does not answer keeps the chat, which waits for it to come back. */
export async function hostChatsWith(
	presetId: string,
	askHost: AskHost,
): Promise<boolean> {
	return askHost(presetId)
		.then(({ supported }) => supported)
		.catch((error) => !requiresNewerHost(presetId, error));
}

/** The first candidate the workspace's host can run as a chat. */
export async function firstHostChatPreset(
	candidates: readonly string[],
	askHost: AskHost,
): Promise<string | undefined> {
	for (const presetId of candidates) {
		if (await hostChatsWith(presetId, askHost)) return presetId;
	}
	return undefined;
}

export function useAskHostChatSupport(): AskHost {
	const utils = workspaceTrpc.useUtils();
	return useCallback(
		(presetId) =>
			utils.sessions.capabilities.fetch(
				{ agent: presetId },
				{ staleTime: STALE_MS },
			),
		[utils],
	);
}

/** Drops the presets the workspace's host reports it cannot run as a chat. */
export function useHostChatPresets(presetIds: readonly string[]): string[] {
	const answers = workspaceTrpc.useQueries((t) =>
		presetIds.map((presetId) =>
			t.sessions.capabilities({ agent: presetId }, { staleTime: STALE_MS }),
		),
	);
	const unsupported = presetIds
		.filter(
			(presetId, index) =>
				answers[index]?.data?.supported === false ||
				requiresNewerHost(presetId, answers[index]?.error),
		)
		.join("\n");
	return useMemo(() => {
		const dropped = new Set(unsupported.split("\n"));
		return presetIds.filter((presetId) => !dropped.has(presetId));
	}, [presetIds, unsupported]);
}
