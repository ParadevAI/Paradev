import { presetForAcpHarness } from "@superset/chat/core";
import type { ChatRuntime } from "@superset/chat-runtime";
import {
	agentModelOverrides,
	resolveModel,
} from "@superset/shared/agent-models";
import type { ChatLaunchAttachment } from "../agents/agents";
import type {
	ChatSessionResult,
	CreateChatSessionInput,
} from "./session-service";
import { sessionsClientId } from "./utils/sessionsClientId";

type ChatTarget = {
	harness: string;
	label: string;
	/** `null`: the default account, with no config inherited from another chat. */
	agentConfigId?: string | null;
	attachments: ChatLaunchAttachment[];
};

export function createChatSession(
	chat: ChatRuntime,
	target: ChatTarget,
	input: CreateChatSessionInput,
	cwd: string,
	terminalId: string = crypto.randomUUID(),
	sessionId?: string,
): ChatSessionResult {
	const commandId = input.commandId ?? crypto.randomUUID();
	const presetId = presetForAcpHarness(target.harness);
	const model = input.model
		? resolveModel(presetId ?? "", input.model).modelId
		: undefined;
	const created = chat.commands.createSession({
		commandId,
		scopeId: input.workspaceId,
		cwd,
		harness: target.harness,
		...(target.agentConfigId !== undefined
			? { agentConfigId: target.agentConfigId }
			: {}),
		terminalId,
		...(sessionId ? { sessionId } : {}),
		...agentModelOverrides(presetId, model, input.effort),
		...(input.mode ? { modeId: input.mode } : {}),
		...(input.resumeSessionId
			? { resume: { harnessSessionId: input.resumeSessionId } }
			: {}),
	});
	const content = [
		...(input.prompt?.trim()
			? [{ type: "text" as const, text: input.prompt }]
			: []),
		...target.attachments.map((attachment) => ({
			type: "attachment" as const,
			...attachment,
		})),
	];
	if (content.length)
		chat.commands.prompt({
			commandId,
			sessionId: created.sessionId,
			clientId: sessionsClientId(commandId),
			content,
		});
	return {
		kind: "chat",
		sessionId: created.sessionId,
		terminalId:
			chat.live.get(created.sessionId)?.terminalId ?? created.sessionId,
		label: target.label,
	};
}
