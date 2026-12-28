import type { SessionSnapshot } from "@superset/chat/core";
import { environmentMcpAllowlist } from "@superset/shared/project-config";
import {
	createContext,
	type ReactNode,
	useContext,
	useMemo,
	useState,
} from "react";
import type { PluginMentionOption } from "renderer/components/PluginMention";

import { appSuccesses } from "./appSuccesses";

function useAppRecoveryState(items?: SessionSnapshot["items"], email?: string) {
	const [dismissed, setDismissed] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const successes = useMemo(() => items && appSuccesses(items), [items]);
	return useMemo(
		() => ({
			email,
			successes,
			dismissed,
			dismiss: (ids: string[]) =>
				setDismissed((previous) => new Set([...previous, ...ids])),
		}),
		[email, successes, dismissed],
	);
}

const AppRecoveryContext = createContext<ReturnType<
	typeof useAppRecoveryState
> | null>(null);

const TranscriptPluginsContext = createContext<readonly PluginMentionOption[]>(
	[],
);

export type PluginAccess = "self" | "owner" | "pending";

const PluginAccessContext = createContext<PluginAccess>("self");
const AllowlistContext = createContext<readonly string[] | null>(null);

export function TranscriptPluginsProvider({
	value,
	access = "self",
	items,
	codexEmail,
	environmentConfig,
	children,
}: {
	value: readonly PluginMentionOption[];
	access?: PluginAccess;
	items?: SessionSnapshot["items"];
	codexEmail?: string | undefined;
	environmentConfig?: string | null | undefined;
	children: ReactNode;
}) {
	const recovery = useAppRecoveryState(
		items,
		access === "self" ? codexEmail : undefined,
	);
	const allowlist = useMemo(
		() => environmentMcpAllowlist(environmentConfig ?? null),
		[environmentConfig],
	);
	return (
		<AllowlistContext.Provider value={allowlist}>
			<PluginAccessContext.Provider value={access}>
				<TranscriptPluginsContext.Provider value={value}>
					<AppRecoveryContext.Provider value={recovery}>
						{children}
					</AppRecoveryContext.Provider>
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

export function useAppRecovery() {
	const local = useAppRecoveryState();
	return useContext(AppRecoveryContext) ?? local;
}
