import { acpStartModes } from "@superset/chat/core";
import type { ChatRuntime } from "@superset/chat-runtime";
import { getAgentModeSupport } from "@superset/shared/agent-models";
import { TRPCError } from "@trpc/server";
import { acpHarnessForPreset } from "../../../chat-v3/acpCatalogue";
import type { HostDb } from "../../../db";
import {
	chatLaunchPresetId,
	resolveHostAgentConfig,
} from "../../../terminal-agents/agent-config";
import { seedDefaultsIfEmpty } from "../settings/agent-configs";

export type AgentMode = { id: string; label: string; description?: string };

export type AgentLaunchModes = {
	agentId: string;
	presetId: string;
	label: string;
	/** Where the launch opens: a chat that this host cannot run opens as a terminal. */
	surface: "chat" | "terminal";
	modes: AgentMode[];
	/** The mode a launch that names none asks for; null when the agent picks. */
	defaultModeId: string | null;
};

type LiveChats = Pick<ChatRuntime, "live">;

function toAgentMode(mode: {
	id: string;
	label: string;
	description?: unknown;
}): AgentMode {
	return {
		id: mode.id,
		label: mode.label,
		...(typeof mode.description === "string"
			? { description: mode.description }
			: {}),
	};
}

export function agentLaunchModes(
	db: HostDb,
	chat: LiveChats | null,
	input: { agent?: string; surface: "chat" | "terminal" },
): AgentLaunchModes[] {
	const agents = seedDefaultsIfEmpty(db).map((row) => row.id);
	return (input.agent ? [input.agent] : agents).map((agent) => {
		const config = resolveHostAgentConfig(db, agent);
		if (!config)
			throw new TRPCError({
				code: "NOT_FOUND",
				message: `No host agent config matching '${agent}' (tried instance id then preset id).`,
			});
		const identity = {
			agentId: config.id,
			presetId: config.presetId,
			label: config.label,
		};
		const launchPresetId = chatLaunchPresetId(config);
		const harness = acpHarnessForPreset(launchPresetId);
		if (input.surface === "chat" && harness && chat?.live.supports(harness)) {
			const start = acpStartModes(launchPresetId);
			return {
				...identity,
				surface: "chat",
				modes: (start?.modes ?? []).map(toAgentMode),
				defaultModeId: start?.defaultModeId ?? null,
			};
		}
		return {
			...identity,
			surface: "terminal",
			modes: (getAgentModeSupport(launchPresetId)?.modes ?? []).map(
				toAgentMode,
			),
			defaultModeId: null,
		};
	});
}

export function liveSessionModes(
	chat: LiveChats | null,
	input: { workspaceId: string; sessionId: string },
): { sessionId: string; modeId: string | null; modes: AgentMode[] } {
	const session = chat?.live.get(input.sessionId);
	if (
		!session ||
		session.scopeId !== input.workspaceId ||
		session.state.status === "dead"
	)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Chat session ${input.sessionId} is not running in workspace ${input.workspaceId}. Resume it to see its modes.`,
		});
	return {
		sessionId: input.sessionId,
		modeId: session.state.modeId ?? null,
		modes: (session.state.availableModes ?? []).map(toAgentMode),
	};
}
