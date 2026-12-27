import { Trans, useLingui } from "@lingui/react/macro";
import type { McpServerScope } from "@superset/shared/mcp-servers";
import { CommandItem } from "@superset/ui/command";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import { PluginIcon } from "renderer/components/PluginIcon";
import type { McpPickerRow } from "../../utils/mcpPickerRows";

const AGENT_LABELS: Record<string, string> = {
	claude: "Claude Code",
	codex: "Codex",
};

export function McpServerRow({
	row,
	onSelect,
}: {
	row: McpPickerRow;
	onSelect: () => void;
}) {
	const { t } = useLingui();
	const isDark = useIsDarkTheme();
	const icon = row.plugin
		? null
		: row.server && getPresetIcon(row.server.agent, isDark);
	const scopeLabels: Record<McpServerScope, string> = {
		user: t({ message: "user", context: "MCP server scope" }),
		project: t({ message: "project", context: "MCP server scope" }),
		local: t({ message: "local", context: "MCP server scope" }),
	};

	const agentLabel = (agent: string) => AGENT_LABELS[agent] ?? agent;

	const subtitle = () => {
		if (!row.server) {
			const name = row.plugin?.displayName ?? row.name;
			return t({ message: `${name} plugin` });
		}
		return `${agentLabel(row.server.agent)} · ${scopeLabels[row.server.scope]}`;
	};

	const status = () => {
		if (row.kind === "available") return <Trans>Available</Trans>;
		if (row.kind === "action") {
			return (
				<span className="rounded-md bg-secondary px-2 py-0.5 text-secondary-foreground">
					{row.action === "install" ? (
						<Trans>Install</Trans>
					) : row.action === "sign-in" ? (
						<Trans>Sign in</Trans>
					) : (
						<Trans>Connect</Trans>
					)}
				</span>
			);
		}
		if (row.reason === "disabled")
			return <Trans>Disabled in agent config</Trans>;
		if (row.reason === "next-session") return <Trans>In your next chat</Trans>;
		if (row.reason === "untrusted") {
			return <Trans>Project not trusted in Codex</Trans>;
		}
		const agent = agentLabel(row.server?.agent ?? "");
		return t({ message: `Configured for ${agent}` });
	};

	return (
		<CommandItem
			value={row.key}
			disabled={row.kind === "unavailable"}
			onSelect={onSelect}
			className="h-11 cursor-pointer gap-2.5 rounded-[10px] px-2"
		>
			{row.plugin ? (
				<PluginIcon className="size-4 rounded" pluginName={row.plugin.name} />
			) : icon ? (
				<img alt="" className="size-4 shrink-0" src={icon} />
			) : (
				<span className="size-4 shrink-0" />
			)}
			<span className="min-w-0 flex-1">
				<span className="block truncate text-[13px] text-foreground">
					{row.name}
				</span>
				<span className="block truncate text-[11px] text-muted-foreground">
					{subtitle()}
				</span>
			</span>
			<span className="max-w-[45%] shrink-0 truncate text-[11px] text-muted-foreground">
				{status()}
			</span>
		</CommandItem>
	);
}
