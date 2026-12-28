import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { isCodexMcpTitle, mcpServerOf } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { i18n } from "@superset/i18n";
import { fileChangeOf } from "../fileChange";
import { paradevToolLabel } from "../paradevToolDisplay";
import { pluginForTool } from "../pluginForMcpServer";
import {
	type ShellIntent,
	type ShellVerb,
	toolCallCommand,
	toolCallIntent,
	unwrapShellCommand,
} from "../shellIntent";

const translate = (message: MessageDescriptor) => i18n._(message);

const SHELL_VERBS = {
	read: {
		running: msg({ message: "Reading", context: "shell intent" }),
		settled: msg({ message: "Read", context: "shell intent" }),
	},
	search: {
		running: msg({ message: "Searching", context: "shell intent" }),
		settled: msg({ message: "Searched", context: "shell intent" }),
	},
	list: {
		running: msg({ message: "Listing", context: "shell intent" }),
		settled: msg({ message: "Listed", context: "shell intent" }),
	},
	write: {
		running: msg({ message: "Writing", context: "shell intent" }),
		settled: msg({ message: "Wrote", context: "shell intent" }),
	},
	edit: {
		running: msg({ message: "Editing", context: "shell intent" }),
		settled: msg({ message: "Edited", context: "shell intent" }),
	},
} satisfies Record<ShellVerb, unknown>;

export type ToolTitle = {
	label: string;
	pluginName?: string | undefined;
	change: ReturnType<typeof fileChangeOf>;
	/** A shell command that only read, searched, listed or wrote. */
	intent: ShellIntent | null;
	/** The label is the command itself, so it is set in mono. */
	command: boolean;
};

export function toolTitle(
	item: ToolCall,
	t = translate,
	plugins: readonly { name: string }[] = [],
	harness?: string,
): ToolTitle {
	const change = fileChangeOf(item);
	const server = mcpServerOf(item);
	const plugin = server ? pluginForTool(plugins, server, harness) : undefined;
	const running = item.status === "running";
	if (change) {
		const verb = running
			? change.kind === "added"
				? msg({ message: "Creating", context: "file change" })
				: change.kind === "deleted"
					? msg({ message: "Deleting", context: "file change" })
					: msg({ message: "Editing", context: "file change" })
			: change.kind === "added"
				? msg({ message: "Created", context: "file change" })
				: change.kind === "deleted"
					? msg({ message: "Deleted", context: "file change" })
					: msg({ message: "Edited", context: "file change" });
		return {
			label: t(verb),
			pluginName: plugin?.name,
			change,
			intent: null,
			command: false,
		};
	}
	if (server) {
		const action = paradevToolLabel(item);
		const generated =
			!item.title ||
			item.title === "Tool call" ||
			item.title === `mcp__${server.name}__${server.tool}` ||
			isCodexMcpTitle(item.title, server) ||
			item.title === `${server.tool} (${server.name})` ||
			item.title === `${server.name}/${server.tool}`;
		const fallback =
			!item.title || item.title === "Tool call"
				? `${server.name}: ${server.tool}`
				: item.title;
		return {
			label: action ? t(action) : plugin && generated ? plugin.tool : fallback,
			pluginName: plugin?.name,
			change: null,
			intent: null,
			command: false,
		};
	}
	const intent = toolCallIntent(item);
	if (intent) {
		const verb = SHELL_VERBS[intent.verb][running ? "running" : "settled"];
		return { label: t(verb), change: null, intent, command: false };
	}
	const execute = item.toolKind === "execute";
	const shell = execute ? toolCallCommand(item) : null;
	// A description the agent wrote is prose; only the command itself is mono.
	const titleIsCommand = shell === null || item.title.endsWith(shell);
	const label =
		running && execute && item.title === "Terminal"
			? t(msg({ message: "Running" }))
			: shell && titleIsCommand
				? item.title.slice(0, -shell.length) + unwrapShellCommand(shell)
				: item.title;
	return {
		label,
		change: null,
		intent: null,
		command: execute && titleIsCommand,
	};
}

export function toolTitleText(
	item: ToolCall,
	t = translate,
	plugins: readonly { name: string }[] = [],
	harness?: string,
): string {
	const { label, change, intent } = toolTitle(item, t, plugins, harness);
	if (change) return `${label} ${change.name}`;
	if (intent) return `${label} ${intent.query ?? intent.path ?? ""}`.trim();
	return label;
}
