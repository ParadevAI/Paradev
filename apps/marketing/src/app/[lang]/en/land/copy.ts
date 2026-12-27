export interface FeatureOverlay {
	id:
		| "agent-independence"
		| "parallel-execution"
		| "cli-sdk"
		| "linux"
		| "mobile";
	title: string;
	description: string;
	note?: string;
}
export interface LandingCopy {
	lead: string;
	emphasis: string;
	title?: string;
	description?: string;
	image?: { url: string; width: number; height: number };
	indexable?: boolean;
	subheadline?: string;
	promoCode?: string;
	badge?: { label: string; href: string };
	feature?: FeatureOverlay;
}
export const landingCopy = {
	"claude-code-parallel-sessions": {
		lead: "Run Claude Code",
		emphasis: "Sessions Side by Side",
		feature: {
			id: "parallel-execution",
			title: "Track your sessions in one window",
			description:
				"Each task gets its own Git worktree. See what’s running and open the diff for a task that’s ready for review.",
		},
	},
	"claude-code-worktrees": {
		lead: "Skip Manual Worktree Setup",
		emphasis: "for Claude Code",
		feature: {
			id: "cli-sdk",
			title: "Start a task from your terminal",
			description:
				"Start a local task on a new branch. Paradev creates the Git worktree and opens a terminal for Claude Code.",
		},
	},
	"codex-cli-worktrees": {
		lead: "Run Codex CLI Tasks",
		emphasis: "in Separate Worktrees",
		feature: {
			id: "parallel-execution",
			title: "Switch tasks without stashing",
			description:
				"Paradev creates a Git worktree for each task. Review one Codex diff while another task keeps running on its own branch.",
		},
	},
	"black-friday": {
		indexable: true,
		image: { url: "/land/black-friday.png", width: 1600, height: 900 },
		lead: "Paradev Pro,",
		emphasis: "Free for 90 Days",
		title: "Black Friday & Cyber Monday: Paradev Pro Free for 90 Days",
		description:
			"Paradev is the open-source workspace for Claude Code, Codex, and any agent. For Black Friday, enter BFCM2026 at checkout to get 90 days of Pro free.",
		subheadline:
			"The open-source workspace for Claude Code, Codex, and any agent.",
		promoCode: "BFCM2026",
		feature: {
			id: "agent-independence",
			title: "Use the best agents with your own subscriptions",
			description:
				"Use the best agents as soon as they come out. Your artifacts, branches, and plugins work across all of them.",
		},
		badge: {
			label: "Black Friday & Cyber Monday offer",
			href: "#black-friday",
		},
	},
	"claude-code-gui": {
		lead: "A Desktop App",
		emphasis: "for Claude Code",
		description:
			"Run Claude Code sessions side by side, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT), for macOS and Linux.",
		subheadline:
			"Run Claude Code sessions side by side, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT).",
		feature: {
			id: "parallel-execution",
			title: "Every Claude Code session in one window",
			description:
				"Each task gets its own worktree, branch and terminal. The sidebar shows which session needs you. Review the diff and PR checks, then merge without leaving the app.",
		},
	},
	"codex-gui": {
		lead: "A Desktop App",
		emphasis: "for Codex CLI",
		description:
			"Run Codex CLI tasks side by side, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT), for macOS and Linux.",
		subheadline:
			"Run Codex CLI tasks side by side, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT).",
		feature: {
			id: "parallel-execution",
			title: "Every Codex task in one window",
			description:
				"Each task gets its own worktree, branch and terminal. See what’s running, open the diff for a task that’s ready, check the PR and merge without leaving the app.",
		},
	},
	"opencode-desktop": {
		lead: "A Desktop App",
		emphasis: "for OpenCode",
		description:
			"Run OpenCode sessions side by side, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT), for macOS and Linux.",
		subheadline:
			"Run OpenCode sessions side by side, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT), for macOS and Linux.",
		feature: {
			id: "parallel-execution",
			title: "Every OpenCode session in one window",
			description:
				"Each task gets its own worktree, branch and terminal. See what’s running, open the diff for a task that’s ready, check the PR and merge without leaving the app.",
		},
	},
	"claude-code-linux": {
		lead: "Claude Code on Linux,",
		emphasis: "in One Desktop App",
		title: "Claude Code on Linux in One Desktop App",
		description:
			"Run Claude Code sessions side by side on Linux, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT). AppImage and .deb.",
		subheadline:
			"Run Claude Code sessions side by side on Linux, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT).",
		feature: {
			id: "linux",
			title: "Runs on your Linux machine",
			description:
				"Install the AppImage or the .deb. Each Claude Code task gets its own worktree, branch and terminal, and you review the diff and PR checks, then merge, in the app.",
			note: "Linux x64 · AppImage · .deb",
		},
	},
	"codex-linux": {
		lead: "Codex on Linux,",
		emphasis: "in One Desktop App",
		title: "Codex on Linux in One Desktop App",
		description:
			"Run Codex CLI tasks side by side on Linux, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT). AppImage and .deb.",
		subheadline:
			"Run Codex CLI tasks side by side on Linux, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT).",
		feature: {
			id: "linux",
			title: "Runs on your Linux machine",
			description:
				"Install the AppImage or the .deb. Each Codex task gets its own worktree, branch and terminal, and you review the diff and PR checks, then merge, in the app.",
			note: "Linux x64 · AppImage · .deb",
		},
	},
	"claude-code-mobile": {
		lead: "Run Claude Code",
		emphasis: "From Your Phone",
		description:
			"Start Claude Code in the Paradev desktop app, then follow the session, answer it and review the diff from iPhone or Android. Mobile is included with Pro.",
		subheadline:
			"Start Claude Code in the desktop app, then follow the session, answer it and review the diff from iPhone or Android. Mobile is included with Pro ($20/user/mo).",
		feature: {
			id: "mobile",
			title: "Answer Claude Code from anywhere",
			description:
				"Start agents, follow sessions live, answer them and review the diff. You can merge the PR from your phone too. For workspaces on your computer, turn on Remote Access and keep it online.",
			note: "iOS and Android · Included with Pro, $20/user/mo",
		},
	},
	"codex-mobile": {
		lead: "Run Codex",
		emphasis: "From Your Phone",
		description:
			"Start Codex in the Paradev desktop app, then follow the task, answer it and review the diff from iPhone or Android. Mobile is included with Pro.",
		subheadline:
			"Start Codex in the desktop app, then follow the task, answer it and review the diff from iPhone or Android. Mobile is included with Pro ($20/user/mo).",
		feature: {
			id: "mobile",
			title: "Answer Codex from anywhere",
			description:
				"Start agents, follow sessions live, answer them and review the diff. You can merge the PR from your phone too. For workspaces on your computer, turn on Remote Access and keep it online.",
			note: "iOS and Android · Included with Pro, $20/user/mo",
		},
	},
	"open-source-coding-agents": {
		lead: "Run Any Coding Agent,",
		emphasis: "Side by Side",
		title: "Run Any Coding Agent Side by Side",
		description:
			"Paradev is an open-source (MIT) workspace for running Claude Code, Codex, OpenCode, Gemini CLI and more in parallel, each in its own Git worktree.",
		subheadline:
			"The open-source (MIT) workspace for Claude Code, Codex, OpenCode, Gemini CLI and any CLI agent. Each task gets its own worktree. Bring your own subscriptions.",
		feature: {
			id: "agent-independence",
			title: "Switch agents without switching tools",
			description:
				"Use the best agents as soon as they come out, with your own subscriptions. Your artifacts, branches, and plugins work across all of them.",
		},
	},
} satisfies Record<string, LandingCopy>;
