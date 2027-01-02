import { msg } from "@lingui/core/macro";
import { Bug, FileDiff, GitBranch, GitPullRequest } from "lucide-react";

export const HOW_IT_WORKS_STEPS = [
	{
		id: "how-it-works",
		chapter: "report",
		icon: Bug,
		title: msg({ message: "The link keeps growing." }),
		description: msg({
			message:
				"Paste a URL into Paradev's Markdown editor and keep typing. Before the fix, every word you typed became part of the link.",
		}),
	},
	{
		id: "features",
		chapter: "workspace",
		icon: GitBranch,
		title: msg({ message: "Give the fix its own branch." }),
		description: msg({
			message:
				"Start a local workspace and ask Codex to fix the bug. Paradev creates a separate Git worktree so you can keep working on your current branch.",
		}),
	},
	{
		id: "diff",
		chapter: "changes",
		icon: FileDiff,
		title: msg({ message: "Review the diff." }),
		description: msg({
			message:
				"Open Changes to see how the fix works. The editor now ends the link at the URL. A regression test checks that the next words stay plain text.",
		}),
	},
	{
		id: "pull-request",
		chapter: "pull-request",
		icon: GitPullRequest,
		title: msg({ message: "Open the pull request." }),
		description: msg({
			message:
				"Compare the same sentence before and after the fix. Then commit, push, and open a pull request on GitHub without leaving Paradev.",
		}),
	},
] as const;
