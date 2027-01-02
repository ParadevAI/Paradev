import type { ChatTransport } from "@superset/chat/client";
import {
	deriveTimeline,
	editedPrompt,
	presetForAnyHarness,
	rewindTranscript,
	type SessionSnapshot,
} from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import {
	BUILTIN_AGENT_LABELS,
	isBuiltinAgentId,
} from "@superset/shared/agent-catalog";
import { buildChatRewindPrompt } from "@superset/shared/session-handoff";

/**
 * Sends `text` in place of a sent message, in a new session that holds only
 * what came before it. Resolves to the new session id.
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
	transport: Pick<ChatTransport, "rewindSession">;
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
	const rewound = await transport.rewindSession({
		commandId,
		sessionId,
		itemId: message.id,
		workspaceId,
		prompt: editedPrompt(message, text),
		...(transcript.trim()
			? {
					handoffPrompt: buildChatRewindPrompt({
						transcript,
						...(agentLabel ? { sourceAgentLabel: agentLabel } : {}),
					}),
				}
			: {}),
	});
	return rewound.sessionId;
}
