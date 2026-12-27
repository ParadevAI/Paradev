import { createContext, type ReactNode, useContext } from "react";
import type { PluginMentionOption } from "renderer/components/PluginMention";

const TranscriptPluginsContext = createContext<readonly PluginMentionOption[]>(
	[],
);

export type PluginAccess = "self" | "owner" | "pending";

const PluginAccessContext = createContext<PluginAccess>("self");

export function TranscriptPluginsProvider({
	value,
	access = "self",
	children,
}: {
	value: readonly PluginMentionOption[];
	access?: PluginAccess;
	children: ReactNode;
}) {
	return (
		<PluginAccessContext.Provider value={access}>
			<TranscriptPluginsContext.Provider value={value}>
				{children}
			</TranscriptPluginsContext.Provider>
		</PluginAccessContext.Provider>
	);
}

export function usePluginAccess() {
	return useContext(PluginAccessContext);
}

export function useTranscriptPlugins(): readonly PluginMentionOption[] {
	return useContext(TranscriptPluginsContext);
}
