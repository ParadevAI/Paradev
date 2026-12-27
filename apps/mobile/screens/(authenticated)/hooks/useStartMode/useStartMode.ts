import { useLingui } from "@lingui/react/macro";
import { acpStartModes } from "@superset/chat/core";
import { useMemo } from "react";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useAcpChatEnabled } from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import {
	type ModeMenuOption,
	modeMenuOptions,
} from "@/screens/(authenticated)/utils/modeMenuOptions";

/** The permission mode a new chat with this agent starts in. Empty for an agent that runs in a terminal. */
export function useStartMode(presetId: string | null | undefined): {
	modes: ModeMenuOption[];
	mode: ModeMenuOption | undefined;
	setMode: (modeId: string) => void;
} {
	const { i18n } = useLingui();
	const chatEnabled = useAcpChatEnabled();
	const saved = useNewSessionPreferencesStore((state) =>
		presetId ? state.modeByAgent[presetId] : undefined,
	);
	const save = useNewSessionPreferencesStore((state) => state.setMode);
	return useMemo(() => {
		const start = chatEnabled ? acpStartModes(presetId) : undefined;
		const modes = modeMenuOptions(start?.modes ?? [], (message) =>
			i18n._(message),
		);
		return {
			modes,
			mode:
				modes.find((mode) => mode.id === saved) ??
				modes.find((mode) => mode.id === start?.defaultModeId),
			setMode: (modeId) => {
				if (presetId) save(presetId, modeId);
			},
		};
	}, [chatEnabled, presetId, saved, save, i18n]);
}
