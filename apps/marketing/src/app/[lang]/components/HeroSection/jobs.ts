import { msg } from "@lingui/core/macro";
import { CalendarClock, FileDiff, GitBranch, Smartphone } from "lucide-react";

export const JOBS = [
	{
		id: "parallel",
		feature: msg({ message: "Workspaces" }),
		Icon: GitBranch,
		label: msg({ message: "Run agents in parallel" }),
		title: msg({ message: "One branch per task" }),
		description: msg({
			message:
				"Give Claude Code the flaky tests and Codex the settings page. Each agent works in a separate Git worktree.",
		}),
		guide: "/first-workspace",
		image: "/images/jobs/parallel.webp",
		alt: msg({
			message: "Claude Code fixes tests while Codex works on dark mode.",
		}),
	},
	{
		id: "review",
		feature: msg({ message: "Changes" }),
		Icon: FileDiff,
		label: msg({ message: "Review changes" }),
		title: msg({ message: "Ask for a fix on the diff" }),
		description: msg({
			message:
				"Select lines in a pull request and send your feedback straight to an agent.",
		}),
		guide: "/diff-viewer",
		image: "/images/jobs/review.webp",
		alt: msg({
			message: "A comment on line 19 with an option to ask Claude Code.",
		}),
	},
	{
		id: "automate",
		feature: msg({ message: "Automations" }),
		Icon: CalendarClock,
		label: msg({ message: "Automate a task" }),
		title: msg({ message: "Schedule a weekly changelog" }),
		description: msg({
			message:
				"Set an automation to draft release notes every Friday using the pull requests your team merged.",
		}),
		guide: "/automations",
		image: "/images/jobs/automate.webp",
		alt: msg({
			message: "The changelog automation runs every Friday at 3 PM.",
		}),
	},
	{
		id: "mobile",
		feature: msg({ message: "Mobile app" }),
		Icon: Smartphone,
		label: msg({ message: "Work from my phone" }),
		title: msg({ message: "Pick up the same workspace" }),
		description: msg({
			message:
				"Start an agent on your computer or in the cloud. Check its work and reply from the Paradev mobile app.",
		}),
		guide: "/mobile",
		image: "/images/jobs/mobile.webp",
		alt: msg({
			message: "On a phone, Claude Code reports that all 20 test runs passed.",
		}),
	},
] as const;
