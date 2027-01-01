import { acpStartModes, askOnlyModeId } from "@superset/chat/core";
import type { SideChat } from "@superset/chat/protocol";

/** The same side chat with another agent, which has its own id for the ask-only mode. */
export function sideChatFor(presetId: string, sideChat: SideChat): SideChat {
	return {
		...sideChat,
		modeId: askOnlyModeId(acpStartModes(presetId)?.modes) ?? "plan",
	};
}
