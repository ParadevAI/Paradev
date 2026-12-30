import { acpStartModes } from "@superset/chat/core";
import {
	CLOUD_AGENT_IDS,
	isCloudAgentId,
	supportsCloudAgentChat,
} from "@superset/shared/cloud-agent-launch";
import { HOST_AGENT_PRESETS } from "@superset/shared/host-agent-presets";
import { TRPCError } from "@trpc/server";
import type { z } from "zod";
import type { cloudAgentModesOutputSchema } from "./schema";

/** A terminal launch in the box takes no chat mode, so it offers none. */
export function cloudAgentModes(
	agent: string | undefined,
	chatEnabled: boolean,
): z.output<typeof cloudAgentModesOutputSchema> {
	if (agent && !isCloudAgentId(agent)) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: `Unknown agent "${agent}"`,
		});
	}
	return (agent ? [agent] : CLOUD_AGENT_IDS).map((presetId) => {
		const start =
			chatEnabled && supportsCloudAgentChat(presetId)
				? acpStartModes(presetId)
				: undefined;
		return {
			presetId,
			label:
				HOST_AGENT_PRESETS.find((preset) => preset.presetId === presetId)
					?.label ?? presetId,
			surface: start ? "chat" : "terminal",
			modes: (start?.modes ?? []).map(({ id, label }) => ({ id, label })),
			defaultModeId: start?.defaultModeId ?? null,
		};
	});
}
