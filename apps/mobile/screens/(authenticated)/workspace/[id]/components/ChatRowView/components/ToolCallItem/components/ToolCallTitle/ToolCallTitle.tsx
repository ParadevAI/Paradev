import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	type FileChange,
	pathLabel,
	type ShellIntent,
	type ShellVerb,
} from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { Diffstat } from "../../../../../Diffstat";
import type { DiffStats } from "../../utils/diffText";
import { toolTitle } from "../../utils/toolTitle";

type Verb = { running: MessageDescriptor; settled: MessageDescriptor };

const CHANGE_VERBS: Record<FileChange["kind"], Verb> = {
	added: {
		running: msg({ message: "Creating", context: "file change" }),
		settled: msg({ message: "Created", context: "file change" }),
	},
	deleted: {
		running: msg({ message: "Deleting", context: "file change" }),
		settled: msg({ message: "Deleted", context: "file change" }),
	},
	modified: {
		running: msg({ message: "Editing", context: "file change" }),
		settled: msg({ message: "Edited", context: "file change" }),
	},
};

const SHELL_VERBS: Record<ShellVerb, Verb> = {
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
};

function intentTarget({ query, path, startLine }: ShellIntent): string {
	return query ?? (path ? pathLabel(path, startLine) : "");
}

export function ToolCallTitle({
	item,
	stats,
}: {
	item: ToolCall;
	stats: DiffStats | null;
}) {
	const { i18n } = useLingui();
	const title = toolTitle(item);
	if (title.kind === "text") {
		return (
			<Text
				className="min-w-0 shrink font-mono text-foreground text-xs"
				numberOfLines={1}
			>
				{title.text}
			</Text>
		);
	}

	const verb =
		title.kind === "change"
			? CHANGE_VERBS[title.change.kind]
			: SHELL_VERBS[title.intent.verb];
	const target =
		title.kind === "change" ? title.change.name : intentTarget(title.intent);
	const intent = title.kind === "intent" ? title.intent : null;
	return (
		<View className="min-w-0 shrink flex-row items-center gap-1.5">
			<Text className="shrink-0 text-muted-foreground text-xs">
				{i18n._(item.status === "running" ? verb.running : verb.settled)}
			</Text>
			<Text
				className="min-w-0 shrink font-mono text-foreground text-xs"
				numberOfLines={1}
			>
				{target}
			</Text>
			{intent?.verb === "search" && intent.path ? (
				<Text
					className="min-w-0 shrink text-muted-foreground text-xs"
					numberOfLines={1}
				>
					<Trans>in {intent.path}</Trans>
				</Text>
			) : null}
			{stats ? (
				<View className="shrink-0">
					<Diffstat {...stats} className="text-xs" />
				</View>
			) : null}
		</View>
	);
}
