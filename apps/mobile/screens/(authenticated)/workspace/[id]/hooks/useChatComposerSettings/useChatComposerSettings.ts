import { useLingui } from "@lingui/react/macro";
import type { ComposerMenuOption } from "@superset/composer";
import { useRouter } from "expo-router";
import { useCallback, useMemo } from "react";
import { useAgentIconUris } from "@/screens/(authenticated)/hooks/useAgentIconUris";
import { modeMenuOption } from "@/screens/(authenticated)/utils/modeMenuOptions";
import { useActiveChatStore } from "../../stores/activeChatStore";

const MODE_OPTION_ID = "mode";

/** The open chat's model and permission mode as chips in the composer. Each opens its own sheet. */
export function useChatComposerSettings({
	workspaceId,
	sessionId,
	agentId,
}: {
	workspaceId: string | undefined;
	sessionId: string | null;
	agentId: string | null | undefined;
}): {
	selectedModel: ComposerMenuOption | undefined;
	launchOptions: ComposerMenuOption[];
	onModelPress: () => void;
	onLaunchOptionPress: () => void;
} {
	const { i18n } = useLingui();
	const router = useRouter();
	const iconUri = useAgentIconUris(useMemo(() => [agentId], [agentId]))[
		agentId ?? ""
	];
	const modelLabel = useActiveChatStore((state) => {
		const options = sessionId
			? state.bySessionId[sessionId]?.configOptions
			: undefined;
		const shown =
			options?.find((option) => option.category === "model") ??
			options?.find((option) => option.category === "thought_level");
		return (
			shown?.options.find((entry) => entry.id === shown.currentValue)?.label ??
			shown?.label
		);
	});
	const mode = useActiveChatStore((state) => {
		const chat = sessionId ? state.bySessionId[sessionId] : undefined;
		return chat?.modes.find((entry) => entry.id === chat.currentModeId);
	});
	const selectedModel = useMemo(
		() =>
			modelLabel ? { id: "model", label: modelLabel, iconUri } : undefined,
		[modelLabel, iconUri],
	);
	const launchOptions = useMemo(
		() =>
			mode
				? [
						{
							id: MODE_OPTION_ID,
							label: modeMenuOption(mode, (message) => i18n._(message)).label,
							muted: true,
						},
					]
				: [],
		[mode, i18n],
	);
	const open = useCallback(
		(sheet: "chat-settings" | "chat-permissions") => {
			if (!workspaceId || !sessionId) return;
			router.push(
				`/(authenticated)/workspace/${workspaceId}/${sheet}?session=${sessionId}`,
			);
		},
		[router, workspaceId, sessionId],
	);
	const onModelPress = useCallback(() => open("chat-settings"), [open]);
	const onLaunchOptionPress = useCallback(
		() => open("chat-permissions"),
		[open],
	);
	return { selectedModel, launchOptions, onModelPress, onLaunchOptionPress };
}
