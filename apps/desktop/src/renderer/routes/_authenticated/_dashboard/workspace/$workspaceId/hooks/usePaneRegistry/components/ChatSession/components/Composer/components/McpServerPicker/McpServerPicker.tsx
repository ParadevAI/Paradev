import { Trans, useLingui } from "@lingui/react/macro";
import type { ComposerChip } from "@superset/chat-ui/PromptInput";
import type { McpServerEntry } from "@superset/shared/mcp-servers";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Command, CommandInput, CommandList } from "@superset/ui/command";
import { cn } from "@superset/ui/utils";
import { workspaceTrpc } from "@superset/workspace-client";
import { RefreshCwIcon, SettingsIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useIsDarkTheme } from "renderer/assets/app-icons/preset-icons";
import { usePluginCatalog } from "renderer/hooks/usePluginCatalog";
import {
	mcpServerChip,
	mcpServerToken,
} from "../../../../utils/mcpServerChips";
import { mcpPickerPlugins } from "../../utils/mcpPickerPlugins";
import { mcpServerIconUrl } from "../../utils/mcpServerIconUrl";
import { McpServerRow } from "./components/McpServerRow";
import { type McpPickerActionRow, mcpPickerRows } from "./utils/mcpPickerRows";

const NO_SERVERS: McpServerEntry[] = [];
const SIGN_IN_REFRESH_MS = 3_000;

type McpServerPickerProps = {
	workspaceId: string;
	presetId: string;
	sessionId: string | undefined;
	/** Plugins installed from this picker before this machine's config caught up. */
	installedHere: ReadonlySet<string>;
	onPick: (chip: ComposerChip) => void;
	onAction: (row: McpPickerActionRow) => void;
	onManage: () => void;
	onClose: () => void;
};

export function McpServerPicker({
	workspaceId,
	presetId,
	sessionId,
	installedHere,
	onPick,
	onAction,
	onManage,
	onClose,
}: McpServerPickerProps) {
	const { t } = useLingui();
	const isDark = useIsDarkTheme();
	const [query, setQuery] = useState("");
	const searchRef = useRef<HTMLInputElement>(null);
	// The command menu's own editor update runs after this mounts and keeps
	// focus in the editor, so focus the search a frame later.
	useEffect(() => {
		const frame = requestAnimationFrame(() => searchRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, []);
	const input = { workspaceId, agent: presetId, sessionId };
	const utils = workspaceTrpc.useUtils();
	const list = workspaceTrpc.agentTooling.listMcpServers.useQuery(input, {
		refetchOnMount: "always",
		refetchInterval: SIGN_IN_REFRESH_MS,
		staleTime: 30_000,
	});
	const [isRefreshing, setIsRefreshing] = useState(false);
	const refresh = async () => {
		setIsRefreshing(true);
		try {
			utils.agentTooling.listMcpServers.setData(
				input,
				await utils.agentTooling.listMcpServers.fetch({
					...input,
					refresh: true,
				}),
			);
		} catch {
		} finally {
			setIsRefreshing(false);
		}
	};
	const servers = list.data?.servers ?? NO_SERVERS;
	const { plugins: catalog } = usePluginCatalog();
	const plugins = useMemo(
		() => mcpPickerPlugins(catalog, installedHere),
		[catalog, installedHere],
	);
	const rows = useMemo(
		() => mcpPickerRows(servers, plugins, query),
		[servers, plugins, query],
	);

	return (
		<Command
			shouldFilter={false}
			loop
			label={t({ message: "Choose an MCP server" })}
			className="h-auto rounded-2xl bg-popover/95 shadow-xl ring-1 ring-border backdrop-blur-sm"
			onKeyDown={(event) => {
				if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
				event.preventDefault();
				event.stopPropagation();
				onClose();
			}}
		>
			<div className="flex items-center pr-1.5 [&>[data-slot=command-input-wrapper]]:flex-1 [&>[data-slot=command-input-wrapper]]:border-b-0">
				<CommandInput
					ref={searchRef}
					value={query}
					onValueChange={setQuery}
					placeholder={t({ message: "Search MCP servers…" })}
				/>
				<button
					type="button"
					aria-label={t({ message: "Read MCP servers again" })}
					onClick={() => void refresh()}
					disabled={isRefreshing}
					className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-default"
				>
					<SpinningIcon
						icon={RefreshCwIcon}
						className={cn(
							"size-3.5",
							isRefreshing && "animate-spin motion-reduce:animate-none",
						)}
					/>
				</button>
			</div>
			<CommandList
				aria-label={t({ message: "MCP servers" })}
				className="max-h-[min(264px,45vh)] border-border border-t p-1"
			>
				{list.isPending ? (
					<p className="px-2 py-2 text-muted-foreground text-xs">
						<Trans>Checking MCP servers…</Trans>
					</p>
				) : list.isError ? (
					<p role="alert" className="px-2 py-2 text-destructive text-xs">
						<Trans>Could not read MCP servers.</Trans>
					</p>
				) : rows.length === 0 ? (
					<p className="px-2 py-2 text-muted-foreground text-xs">
						{query ? (
							<Trans>No matching MCP servers</Trans>
						) : (
							<Trans>No MCP servers found</Trans>
						)}
					</p>
				) : (
					rows.map((row) => (
						<McpServerRow
							key={row.key}
							row={row}
							onSelect={() => {
								if (row.kind === "available") {
									onPick(
										mcpServerChip(
											row.server.name,
											mcpServerToken(row.server, servers),
											mcpServerIconUrl(
												row.server.agent,
												row.plugin?.name,
												isDark,
											),
										),
									);
								} else if (row.kind === "action") onAction(row);
							}}
						/>
					))
				)}
			</CommandList>
			<button
				type="button"
				onClick={onManage}
				className="flex w-full cursor-pointer items-center gap-2 border-border border-t px-3 py-2 text-left text-muted-foreground text-xs transition-colors hover:bg-accent hover:text-foreground"
			>
				<SettingsIcon className="size-3.5" />
				<Trans>Manage plugins…</Trans>
			</button>
		</Command>
	);
}
