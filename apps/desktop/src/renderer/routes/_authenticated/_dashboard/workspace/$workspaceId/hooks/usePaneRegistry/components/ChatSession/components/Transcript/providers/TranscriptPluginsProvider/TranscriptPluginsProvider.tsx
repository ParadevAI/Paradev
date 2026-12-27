import { environmentMcpAllowlist } from "@superset/shared/project-config";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { PluginMentionOption } from "renderer/components/PluginMention";

const TranscriptPluginsContext = createContext<readonly PluginMentionOption[]>(
	[],
);

export type PluginAccess = "self" | "owner" | "pending";

const PluginAccessContext = createContext<PluginAccess>("self");
const AllowlistContext = createContext<readonly string[] | null>(null);

export function TranscriptPluginsProvider({
	value,
	access = "self",
	environmentConfig,
	children,
}: {
	value: readonly PluginMentionOption[];
	access?: PluginAccess;
	environmentConfig?: string | null | undefined;
	children: ReactNode;
}) {
	const allowlist = useMemo(
		() => environmentMcpAllowlist(environmentConfig ?? null),
		[environmentConfig],
	);
	return (
		<AllowlistContext.Provider value={allowlist}>
			<PluginAccessContext.Provider value={access}>
				<TranscriptPluginsContext.Provider value={value}>
					{children}
				</TranscriptPluginsContext.Provider>
			</PluginAccessContext.Provider>
		</AllowlistContext.Provider>
	);
}

export function usePluginAccess() {
	return useContext(PluginAccessContext);
}

export function useTranscriptPlugins(): readonly PluginMentionOption[] {
	return useContext(TranscriptPluginsContext);
}

export function usePluginAllowlist() {
	return useContext(AllowlistContext);
}
