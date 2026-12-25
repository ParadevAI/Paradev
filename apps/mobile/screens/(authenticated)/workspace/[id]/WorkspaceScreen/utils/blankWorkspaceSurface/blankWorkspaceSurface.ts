import { PRE_CAPABILITIES_CHAT_MIN_HOST_VERSION } from "@superset/shared/host-version";
import { canFallbackToTerminal } from "@/screens/(authenticated)/utils/hostChatsWith";
import { hostStartsChats } from "@/screens/(authenticated)/utils/hostStartsChats";

export type BlankWorkspaceLaunch =
	| { kind: "chat"; modeId: string | undefined }
	| { kind: "terminal" }
	| { kind: "error" };

/**
 * Decides whether a blank-workspace submit opens a chat, falls back to a
 * terminal, or rejects because a narrower permission mode cannot safely run
 * in a terminal. Pre-capabilities presets preserve terminal fallback when
 * `hostStartsChats(hostVersion)` is false (below 1.37 or unknown version).
 */
export function blankWorkspaceLaunch({
	chatRequested,
	hostSupportsChat,
	hostVersion,
	presetId,
	modeId,
}: {
	chatRequested: boolean;
	hostSupportsChat: boolean;
	hostVersion: string | null | undefined;
	presetId: string;
	modeId: string | undefined;
}): BlankWorkspaceLaunch {
	if (!chatRequested) return { kind: "terminal" };
	const hostCanStartChat = hostStartsChats(hostVersion);
	if (hostSupportsChat && hostCanStartChat) {
		return { kind: "chat", modeId };
	}
	if (
		!hostCanStartChat &&
		Object.hasOwn(PRE_CAPABILITIES_CHAT_MIN_HOST_VERSION, presetId)
	) {
		return { kind: "terminal" };
	}
	if (!canFallbackToTerminal(presetId, modeId)) {
		return { kind: "error" };
	}
	return { kind: "terminal" };
}
