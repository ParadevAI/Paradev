import type { ChatTransport } from "@superset/chat/client";
import {
	deriveTimeline,
	parseAttachmentTags,
	presetForAnyHarness,
	rewindTranscript,
	type SessionSnapshot,
	userMessageText,
	withQuotedReplies,
} from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import {
	BUILTIN_AGENT_LABELS,
	isBuiltinAgentId,
} from "@superset/shared/agent-catalog";
import { buildChatRewindPrompt } from "@superset/shared/session-handoff";

/**
 * Sends `text` in place of a sent message. The host opens a new session that
 * ends just before the message, and the old one closes. Resolves to the new
 * session id.
 */
export async function rewindChat({
	transport,
	workspaceId,
	sessionId,
	commandId,
	snapshot,
	message,
	text,
}: {
	transport: Pick<ChatTransport, "rewindSession" | "closeSession">;
	workspaceId: string;
	sessionId: string;
	commandId: string;
	snapshot: SessionSnapshot;
	message: UserMessage;
	text: string;
}): Promise<string> {
	const harness = snapshot.session?.harness;
	const presetId = harness ? presetForAnyHarness(harness) : undefined;
	const agentLabel =
		presetId && isBuiltinAgentId(presetId)
			? BUILTIN_AGENT_LABELS[presetId]
			: undefined;
	const transcript = rewindTranscript(
		deriveTimeline(snapshot, { nestChildItems: true, harness }),
		message.id,
		snapshot,
		agentLabel ?? "Agent",
	);
	const { automation, quotes } = parseAttachmentTags(userMessageText(message));
	const rewound = await transport.rewindSession({
		commandId,
		sessionId,
		itemId: message.id,
		workspaceId,
		prompt: (automation?.prefix ?? "") + withQuotedReplies(quotes, text),
		...(transcript.trim()
			? {
					handoffPrompt: buildChatRewindPrompt({
						transcript,
						...(agentLabel ? { sourceAgentLabel: agentLabel } : {}),
					}),
				}
			: {}),
	});
	void transport.closeSession({ sessionId }).catch((error: unknown) => {
		console.warn("[chat] could not close the edited chat", error);
	});
	return rewound.sessionId;
}
