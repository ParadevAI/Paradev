import { FileIcon, FolderGit2Icon, PlugIcon } from "lucide-react";
import type { MentionSection } from "../../hooks/useMentionSources";
import type { ComposerMentionEntry } from "../../types";

function entry(
	id: string,
	label: string,
	description?: string,
	extra: Partial<ComposerMentionEntry> = {},
): ComposerMentionEntry {
	return { id, label, description, select: () => {}, ...extra };
}

export const FILES: MentionSection = {
	providerId: "files",
	title: "Files",
	isLoading: false,
	entries: [
		entry("f1", "reconnect.ts", "src/relay", {
			icon: <FileIcon className="size-4" />,
		}),
		entry("f2", "socket.ts", "src/relay", {
			icon: <FileIcon className="size-4" />,
		}),
		entry("f3", "src", "folder", {
			icon: <FolderGit2Icon className="size-4" />,
			opensSubmenu: true,
		}),
	],
};

export const APPS: MentionSection = {
	providerId: "apps",
	title: "Apps",
	isLoading: false,
	entries: [
		entry("a1", "Linear", "Issues and projects", {
			icon: <PlugIcon className="size-4" />,
		}),
		entry("a2", "Sentry", "Errors", { icon: <PlugIcon className="size-4" /> }),
	],
};

export const LOADING: MentionSection = {
	providerId: "issues",
	title: "Issues",
	isLoading: true,
	entries: [],
};

export const LOADING_WITH_TEXT: MentionSection = {
	...LOADING,
	providerId: "pulls",
	title: "Pull requests",
	loadingState: "Asking GitHub…",
};

export const FAILED: MentionSection = {
	providerId: "slack",
	title: "Slack",
	isLoading: false,
	entries: [],
	error: "Slack did not answer. Try again in a minute.",
};

export const EMPTY: MentionSection = {
	providerId: "people",
	title: "People",
	isLoading: false,
	entries: [],
	emptyState: "No one matches “zz”",
};

const LONG = `exponentialBackoffWithJitterAndCeiling${"AndMore".repeat(8)}.ts`;

export const LONG_TEXT: MentionSection = {
	providerId: "long",
	title: "Files",
	isLoading: false,
	entries: [
		entry(
			"l1",
			LONG,
			`packages/host-service/src/terminal/session/reconnect/strategies/${"nested/".repeat(6)}`,
			{
				icon: <FileIcon className="size-4" />,
			},
		),
		entry(
			"l2",
			"reconnect.ts",
			"Eine sehr lange Beschreibung, die in schmalen Fenstern abgeschnitten werden muss",
		),
	],
};

export const LONG_NO_DESCRIPTION: MentionSection = {
	providerId: "projects",
	title: "Projects",
	isLoading: false,
	entries: [
		entry("p1", `relay-${"reconnect-backoff-".repeat(6)}service`, undefined, {
			icon: <FolderGit2Icon className="size-4" />,
		}),
		entry("p2", "relay", undefined, {
			icon: <FolderGit2Icon className="size-4" />,
		}),
	],
};

export const MANY: MentionSection = {
	providerId: "many",
	title: "Workspaces",
	isLoading: false,
	entries: Array.from({ length: 40 }, (_, index) =>
		entry(`w${index}`, `workspace-${index + 1}`, "local", {
			icon: <FolderGit2Icon className="size-4" />,
		}),
	),
};
