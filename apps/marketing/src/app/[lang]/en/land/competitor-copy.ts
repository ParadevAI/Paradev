import { COMPANY } from "@superset/shared/constants";
import type { LandingCopy } from "./copy";

export interface ComparisonRow {
	label: string;
	paradev: string;
	competitor: string;
}

export interface SwitchStep {
	title: string;
	detail: string;
	download?: boolean;
}

export interface Comparison {
	competitor: string;
	rows: ComparisonRow[];
	sourceHref: string;
	steps: SwitchStep[];
	guide?: { label: string; href: string };
}

export interface CompetitorLandingCopy extends LandingCopy {
	comparison: Comparison;
}

const ANY_AGENT =
	"Any CLI agent: Claude Code, Codex, OpenCode, Gemini CLI and more";
const WORKTREE = "Yes, with its own branch and terminal";
const REVIEW = "Diffs, PR checks and merge in the app";
const DOWNLOAD_STEP: SwitchStep = {
	title: "Download Paradev",
	detail: "Free for one user. macOS and Linux.",
	download: true,
};

export const competitorCopy = {
	"vibe-kanban-alternative": {
		lead: "A Vibe Kanban Alternative",
		emphasis: "for Parallel Agents",
		title: "Vibe Kanban Alternative for Parallel Coding Agents",
		description:
			"Paradev runs every agent Vibe Kanban supports, each in its own Git worktree. Import your worktrees, review diffs and merge in one app. Open source (MIT).",
		subheadline:
			"Run Claude Code, Codex, OpenCode and every agent Vibe Kanban supports, each in its own Git worktree. Import your worktrees and keep going.",
		comparison: {
			competitor: "Vibe Kanban",
			sourceHref: "/compare/superset-vs-vibe-kanban",
			rows: [
				{
					label: "Agents",
					paradev: ANY_AGENT,
					competitor: "10 agents, including Claude Code, Codex and OpenCode",
				},
				{
					label: "Worktree per task",
					paradev: WORKTREE,
					competitor: "Yes, one per workspace",
				},
				{
					label: "Review and merge",
					paradev: REVIEW,
					competitor: "Review and Git operations in the app",
				},
				{
					label: "How it runs",
					paradev: "Desktop app for macOS and Linux",
					competitor: "Local app, started with npx vibe-kanban",
				},
				{
					label: "Remote and cloud",
					paradev: "Remote machines on Pro, cloud workspaces on Team",
					competitor: "Local, with self-hosting docs in its repo",
				},
				{
					label: "Development",
					paradev: "Actively developed",
					competitor: "Community-maintained",
				},
				{
					label: "License",
					paradev: "Open source (MIT)",
					competitor: "Open source (Apache-2.0)",
				},
			],
			steps: [
				DOWNLOAD_STEP,
				{
					title: "Import your worktrees",
					detail:
						"Add the same repo, then open Import in the New Workspace modal. Each worktree becomes a workspace on its branch, with its unfinished changes.",
				},
				{
					title: "Start your agent",
					detail:
						"Open a terminal in the workspace and run the agent you used before. It works on the same branch and files.",
				},
			],
			guide: {
				label: "Full migration guide",
				href: "/compare/vibe-kanban-alternative#how-to-move-from-vibe-kanban-to-paradev",
			},
		},
	},
	"claude-squad-alternative": {
		lead: "A Claude Squad Alternative",
		emphasis: "in One Desktop App",
		title: "Claude Squad Alternative: Parallel Agents in a Desktop App",
		description:
			"Run Claude Code, Codex and any CLI agent in parallel Git worktrees. Review diffs and PR checks, and merge, in one desktop app. Open source (MIT).",
		subheadline:
			"Run Claude Code, Codex and any CLI agent in parallel, each in its own Git worktree. Review diffs and PR checks, and merge, in the same window.",
		comparison: {
			competitor: "Claude Squad",
			sourceHref: "/compare/superset-vs-claude-squad",
			rows: [
				{
					label: "App",
					paradev: "Desktop app for macOS and Linux",
					competitor: "Terminal app (TUI) for macOS and Linux",
				},
				{
					label: "Agents",
					paradev: ANY_AGENT,
					competitor:
						"Claude Code, Codex, Gemini, Aider, OpenCode, Amp and custom agents",
				},
				{
					label: "Worktree per task",
					paradev: WORKTREE,
					competitor: "Yes, with a tmux session per agent",
				},
				{
					label: "Review and merge",
					paradev: REVIEW,
					competitor: "In the agent or your editor",
				},
				{
					label: "Remote and cloud",
					paradev: "Remote machines on Pro, cloud workspaces on Team",
					competitor: "Local",
				},
				{
					label: "Mobile",
					paradev: "iOS and Android app on Pro",
					competitor: "No mobile app",
				},
				{
					label: "License",
					paradev: "Open source (MIT)",
					competitor: "Open source (AGPL-3.0)",
				},
			],
			steps: [
				DOWNLOAD_STEP,
				{
					title: "Add your repo",
					detail:
						"Open Import in the New Workspace modal to bring in the Git worktrees already in the repo, with their unfinished changes.",
				},
				{
					title: "Start a workspace per task",
					detail:
						"Paradev creates the worktree and branch, and opens a terminal for Claude Code, Codex or any CLI agent.",
				},
			],
		},
	},
	"conductor-alternative": {
		lead: "A Conductor Alternative",
		emphasis: "for Any CLI Agent",
		title: "Conductor Alternative for Any CLI Agent",
		description:
			"Run Claude Code, Codex, Cursor Agent, OpenCode or any CLI agent in parallel Git worktrees on macOS and Linux. Import your Conductor worktrees. Open source (MIT).",
		subheadline:
			"Run Claude Code, Codex, Cursor Agent, OpenCode or any CLI agent in parallel Git worktrees, on macOS and Linux. Paradev imports your Conductor worktrees in place.",
		comparison: {
			competitor: "Conductor",
			sourceHref: "/compare/superset-vs-conductor",
			rows: [
				{
					label: "New users",
					paradev: "Free download, free for one user",
					competitor: "Closed to new sign-ups and downloads",
				},
				{
					label: "Agents",
					paradev:
						"Any CLI agent: Claude Code, Codex, Cursor Agent, OpenCode, Gemini CLI, Amp and more",
					competitor: "Claude Code, Codex, Cursor, OpenCode",
				},
				{
					label: "Worktree per task",
					paradev: WORKTREE,
					competitor: "Yes",
				},
				{
					label: "Platforms",
					paradev: "macOS, Linux",
					competitor: "macOS",
				},
				{
					label: "Cloud workspaces",
					paradev: "On Team plans and up",
					competitor: "Conductor Cloud has shut down",
				},
				{
					label: "License",
					paradev: "Open source (MIT)",
					competitor: "Proprietary",
				},
			],
			steps: [
				DOWNLOAD_STEP,
				{
					title: "Add your repos",
					detail:
						"Paradev finds your Conductor worktrees and imports them in place, with uncommitted changes.",
				},
				{
					title: "Pick your agents",
					detail: "They run on the subscriptions and keys you already have.",
				},
			],
			guide: {
				label: "Migration guide",
				href: `${COMPANY.DOCS_URL}/migrate-from-conductor`,
			},
		},
	},
} satisfies Record<string, CompetitorLandingCopy>;
