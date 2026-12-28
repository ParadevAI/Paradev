import { useLingui } from "@lingui/react/macro";
import type {
	ComposerActionContext,
	ComposerChip,
} from "@superset/chat-ui/PromptInput";
import { mcpPluginEntry } from "@superset/shared/project-config";
import { workspaceTrpc } from "@superset/workspace-client";
import { useNavigate } from "@tanstack/react-router";
import {
	type ReactNode,
	type RefObject,
	useCallback,
	useRef,
	useState,
} from "react";
import { ConnectConnectorDialog } from "renderer/components/ConnectorSection";
import { PluginIcon } from "renderer/components/PluginIcon";
import { useInstallAfterConnect } from "renderer/routes/_authenticated/_dashboard/hooks/useInstallAfterConnect";
import { usePluginMutations } from "renderer/routes/_authenticated/_dashboard/hooks/usePluginMutations";
import { resolveMcpServerName } from "../../../../utils/mcpServerChips";
import { McpServerPicker } from "../../components/McpServerPicker";
import type { McpPickerActionRow } from "../../components/McpServerPicker/utils/mcpPickerRows";
import type { McpPickerPlugin } from "../../utils/mcpPickerPlugins";

type McpServerPickerControls = {
	available: boolean;
	serverNameOf: (chip: ComposerChip) => string | null;
	dialog: ReactNode;
	open: RefObject<(ctx: ComposerActionContext) => void>;
};

export function useMcpServerPicker({
	workspaceId,
	presetId,
	sessionId,
}: {
	workspaceId: string;
	presetId: string | undefined;
	sessionId: string | undefined;
}): McpServerPickerControls {
	const { t } = useLingui();
	const navigate = useNavigate();
	const utils = workspaceTrpc.useUtils();
	const { install } = usePluginMutations();
	const installAfterConnect = useInstallAfterConnect();
	const input = { workspaceId, agent: presetId ?? "", sessionId };
	const listed = workspaceTrpc.agentTooling.listMcpServers.useQuery(input, {
		enabled: presetId !== undefined,
	}).data;
	const pickerAgent = listed?.supported === true ? presetId : undefined;
	const cached = listed?.servers;
	const [connecting, setConnecting] = useState<{
		plugin: McpPickerPlugin;
		connector: string;
	} | null>(null);
	const contextRef = useRef<ComposerActionContext | null>(null);
	const installedHereRef = useRef<ReadonlySet<string>>(new Set());
	const pendingInstallRef = useRef<Promise<void>>(Promise.resolve());
	const openRef = useRef<(ctx: ComposerActionContext) => void>(() => {});

	const refresh = () =>
		utils.agentTooling.listMcpServers
			.fetch({ ...input, refresh: true })
			.then((data) => utils.agentTooling.listMcpServers.setData(input, data))
			.catch(() => {});

	const reopen = () => {
		const ctx = contextRef.current;
		if (ctx) openRef.current(ctx);
	};

	const markInstalled = (plugin: McpPickerPlugin) => {
		installedHereRef.current = new Set([
			...installedHereRef.current,
			mcpPluginEntry(plugin),
		]);
	};

	const runAction = async (row: McpPickerActionRow) => {
		const { plugin } = row;
		if (row.action === "connect") {
			setConnecting({ plugin, connector: row.connector });
			return;
		}
		try {
			await install(plugin.name, plugin.marketplace);
		} catch {
			return;
		}
		markInstalled(plugin);
		await refresh();
		reopen();
	};
	const runActionRef = useRef(runAction);
	runActionRef.current = runAction;

	openRef.current = (ctx) => {
		if (!pickerAgent) return;
		contextRef.current = ctx;
		ctx.openPanel({
			title: t({ message: "MCP servers" }),
			bare: true,
			render: ({ close }) => (
				<McpServerPicker
					presetId={pickerAgent}
					sessionId={sessionId}
					installedHere={installedHereRef.current}
					workspaceId={workspaceId}
					onPick={(chip) => {
						ctx.insertChip(chip);
						close();
					}}
					onAction={(row) => {
						close();
						void runActionRef.current(row);
					}}
					onManage={() => {
						close();
						void navigate({ to: "/plugins" });
					}}
					onClose={close}
				/>
			),
		});
	};

	const dialog = (
		<ConnectConnectorDialog
			slug={connecting?.connector ?? null}
			connectOnly
			icon={
				connecting ? (
					<PluginIcon className="size-12" pluginName={connecting.plugin.name} />
				) : undefined
			}
			onConnected={() => {
				const plugin = connecting?.plugin;
				if (!plugin) return;
				pendingInstallRef.current = installAfterConnect(
					plugin.name,
					plugin.marketplace,
				).then(
					(installed) => {
						if (installed) markInstalled(plugin);
					},
					() => {},
				);
			}}
			onOpenChange={(open) => {
				if (open) return;
				setConnecting(null);
				void pendingInstallRef.current.then(refresh).then(reopen);
			}}
		/>
	);

	const serverNameOf = useCallback(
		(chip: ComposerChip) => resolveMcpServerName(chip, cached ?? [], presetId),
		[cached, presetId],
	);

	return {
		available: pickerAgent !== undefined,
		serverNameOf,
		dialog,
		open: openRef,
	};
}
