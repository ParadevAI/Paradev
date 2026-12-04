import { COMPANY } from "@superset/shared/constants";
import type { LandingCopy } from "./copy";

export interface LandingMedia {
	src: string;
	width: number;
	height: number;
	alt: string;
	/** CSS object-position, also the zoom origin. */
	focus?: string;
	zoom?: number;
}

export interface ProofPoint {
	title: string;
	description: string;
	media: LandingMedia;
}

export interface ComparisonMark {
	yes: boolean;
	note?: string;
}

export interface ComparisonRow {
	label: string;
	paradev: ComparisonMark;
	competitor: ComparisonMark;
}

export interface SwitchStep {
	title: string;
	detail: string;
}

export interface Comparison {
	competitor: string;
	sourceHref: string;
	rows: ComparisonRow[];
	steps: SwitchStep[];
	guide?: { label: string; href: string };
}

export interface FaqItem {
	question: string;
	answer: string;
	link?: { label: string; href: string };
}

export interface CompetitorLandingCopy
	extends Pick<
		LandingCopy,
		"lead" | "emphasis" | "title" | "description" | "indexable"
	> {
	subheadline: string;
	hero: LandingMedia;
	comparison: Comparison;
	proofPoints: [ProofPoint, ProofPoint, ProofPoint];
	testimonialIds: [string, string, string];
	faq: FaqItem[];
	cta: string;
}

const SESSION_AND_DIFF: LandingMedia = {
	src: "/changelog/2026-11-01-right-pane-hero.png",
	width: 2200,
	height: 1272,
	alt: "Paradev with a Claude Code session on the left and the diff it made on the right",
	focus: "20% 35%",
	zoom: 1.4,
};

const WORKSPACES: LandingMedia = {
	src: "/changelog/2026-08-16-workspaces-hero.png",
	width: 2200,
	height: 1430,
	alt: "The Workspaces page listing agent sessions, each on its own branch, grouped into working and needs review",
	focus: "51% 28%",
	zoom: 1.6,
};

const REVIEW_AND_MERGE: LandingMedia = {
	src: "/changelog/2026-09-13-pr-pane-hero.png",
	width: 2200,
	height: 1272,
	alt: "A pull request open in Paradev, with its description, changed files and the Merge button",
	focus: "35% 25%",
	zoom: 1.45,
};

const MULTI_WINDOW: LandingMedia = {
	src: "/changelog/2026-08-23-multi-window.png",
	width: 2200,
	height: 1272,
	alt: "Two Paradev windows side by side, each with an agent session on its own branch",
	focus: "50% 45%",
	zoom: 1.2,
};

const AGENT_PICKER: LandingMedia = {
	src: "/changelog/2026-08-02-add-agent-picker.png",
	width: 2200,
	height: 1347,
	alt: "The Add agent list in Paradev settings, with the launch command of a custom agent",
	focus: "30% 40%",
	zoom: 1.15,
};

const ANY_AGENT_PROOF: ProofPoint = {
	title: "Any CLI agent",
	description:
		"Claude Code, Codex, Cursor Agent, OpenCode, Gemini CLI, Amp and more are built in. Add any other CLI agent with its launch command.",
	media: AGENT_PICKER,
};

const REVIEW_PROOF: ProofPoint = {
	title: "Review and merge in the app",
	description:
		"Read the diff, check the PR and its checks, then merge without leaving the window.",
	media: REVIEW_AND_MERGE,
};

const yes = (note?: string): ComparisonMark => ({ yes: true, note });
const no = (note?: string): ComparisonMark => ({ yes: false, note });

const DOWNLOAD_STEP: SwitchStep = {
	title: "Download Paradev",
	detail: "Free for one user. macOS and Linux.",
};

const ANY_AGENT_NOTE =
	"Claude Code, Codex, Cursor Agent, OpenCode, Gemini CLI, Amp and any CLI you add";

const SUBSCRIPTIONS_FAQ: FaqItem = {
	question: "Do my agent subscriptions carry over?",
	answer:
		"Yes. Agents run on your own subscriptions and API keys. Paradev never proxies model calls.",
};

const IMPORT_ANSWER =
	"Yes. Add the same repo, then open the Import tab in the New Workspace modal, or right-click the project and choose Import untracked worktrees. Each worktree becomes a workspace on its existing branch, with its unfinished changes.";

const FREE_FAQ: FaqItem = {
	question: "Is it free?",
	answer:
		"Yes, for one user: local workspaces, the desktop app and the CLI are free, and the code is open source (MIT). Pro adds remote access, automations, Slack and Linear, and the phone app.",
	link: { label: "See pricing", href: "/pricing" },
};

export const competitorCopy = {
	"conductor-alternative": {
		lead: "A Conductor Alternative",
		emphasis: "for Any CLI Agent",
		title: "Conductor Alternative for Any CLI Agent",
		description:
			"Run Claude Code, Codex, Cursor Agent, OpenCode or any CLI agent in parallel Git worktrees on macOS and Linux. Import your Conductor worktrees. Open source (MIT).",
		subheadline:
			"Run Claude Code, Codex, Cursor Agent, OpenCode or any CLI agent in parallel Git worktrees, on macOS and Linux. Paradev imports your Conductor worktrees in place.",
		hero: SESSION_AND_DIFF,
		comparison: {
			competitor: "Conductor",
			sourceHref: "/compare/superset-vs-conductor",
			rows: [
				{
					label: "Any CLI agent",
					paradev: yes(ANY_AGENT_NOTE),
					competitor: no("Claude Code, Codex, Cursor, OpenCode"),
				},
				{
					label: "A Git worktree per task",
					paradev: yes(),
					competitor: yes(),
				},
				{
					label: "Diffs, PR checks and merge in the app",
					paradev: yes(),
					competitor: yes(),
				},
				{
					label: "Linux",
					paradev: yes("macOS and Linux"),
					competitor: no("macOS"),
				},
				{
					label: "Open source",
					paradev: yes("MIT"),
					competitor: no("Proprietary"),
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
		proofPoints: [
			ANY_AGENT_PROOF,
			{
				title: "A worktree for every task",
				description:
					"Each task runs on its own branch and terminal. The Workspaces page shows which ones are working and which need review.",
				media: WORKSPACES,
			},
			REVIEW_PROOF,
		],
		testimonialIds: ["luk_designer", "MrJamesHenry", "pulkit_gupta2"],
		faq: [
			{
				question: "Can I bring my Conductor workspaces?",
				answer:
					"Yes. Add the same repo folder, then right-click the project and choose Import untracked worktrees. Each workspace keeps its path, branch and uncommitted changes. Nothing is copied or moved.",
				link: {
					label: "Read the migration guide",
					href: `${COMPANY.DOCS_URL}/migrate-from-conductor`,
				},
			},
			{
				question: "Which agents does it run?",
				answer:
					"Any CLI agent: Claude Code, Codex, Cursor Agent, OpenCode, Gemini CLI, Amp, or a custom agent you add with its launch command.",
			},
			SUBSCRIPTIONS_FAQ,
			{
				question: "Does it run on Linux and Windows?",
				answer:
					"The desktop app runs on macOS and Linux. Windows is not available yet.",
			},
			FREE_FAQ,
		],
		cta: "Run any CLI agent in its own worktree.",
	},
	"vibe-kanban-alternative": {
		lead: "A Vibe Kanban Alternative",
		emphasis: "for Parallel Agents",
		title: "Vibe Kanban Alternative for Parallel Coding Agents",
		description:
			"Paradev runs every agent Vibe Kanban supports, each in its own Git worktree. Import your worktrees, review diffs and merge in one app. Open source (MIT).",
		subheadline:
			"Run Claude Code, Codex, OpenCode and every agent Vibe Kanban supports, each in its own Git worktree. Import your worktrees and keep going.",
		hero: WORKSPACES,
		comparison: {
			competitor: "Vibe Kanban",
			sourceHref: "/compare/superset-vs-vibe-kanban",
			rows: [
				{
					label: "Any CLI agent",
					paradev: yes(ANY_AGENT_NOTE),
					competitor: no(
						"10 agents, including Claude Code, Codex and OpenCode",
					),
				},
				{
					label: "A Git worktree per task",
					paradev: yes(),
					competitor: yes("One per workspace"),
				},
				{
					label: "Review and Git actions in the app",
					paradev: yes("Diffs, PR checks and merge"),
					competitor: yes("Review and Git operations"),
				},
				{
					label: "Desktop app",
					paradev: yes("macOS and Linux"),
					competitor: no("Local app, started with npx vibe-kanban"),
				},
				{
					label: "Remote machines and cloud",
					paradev: yes("Remote machines on Pro, cloud workspaces on Team"),
					competitor: no("Local, with self-hosting docs in its repo"),
				},
				{
					label: "Open source",
					paradev: yes("MIT"),
					competitor: yes("Apache-2.0"),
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
		proofPoints: [
			ANY_AGENT_PROOF,
			{
				title: "Sessions side by side",
				description:
					"Each task gets its own Git worktree, branch and terminal. Start the next one while the others run.",
				media: MULTI_WINDOW,
			},
			REVIEW_PROOF,
		],
		testimonialIds: ["ivenvd", "charlielamb", "chrislaupama"],
		faq: [
			{
				question: "Can I bring my Vibe Kanban worktrees?",
				answer: IMPORT_ANSWER,
				link: {
					label: "Read the migration steps",
					href: "/compare/vibe-kanban-alternative#how-to-move-from-vibe-kanban-to-paradev",
				},
			},
			{
				question: "Does it run the agents I use in Vibe Kanban?",
				answer:
					"Yes. Paradev runs any CLI agent, including Claude Code, Codex, OpenCode, Gemini CLI and Amp. Add any other agent with its launch command.",
			},
			{
				question: "Can I still see all my tasks at once?",
				answer:
					"Yes. The Workspaces page groups every workspace by state, such as working, needs review and merged, across your machines. It also has a board view.",
			},
			SUBSCRIPTIONS_FAQ,
			FREE_FAQ,
		],
		cta: "Import your worktrees and keep going.",
	},
	"claude-squad-alternative": {
		lead: "A Claude Squad Alternative",
		emphasis: "in One Desktop App",
		title: "Claude Squad Alternative: Parallel Agents in a Desktop App",
		description:
			"Run Claude Code, Codex and any CLI agent in parallel Git worktrees. Review diffs and PR checks, and merge, in one desktop app. Open source (MIT).",
		subheadline:
			"Run Claude Code, Codex and any CLI agent in parallel, each in its own Git worktree. Review diffs and PR checks, and merge, in the same window.",
		hero: SESSION_AND_DIFF,
		comparison: {
			competitor: "Claude Squad",
			sourceHref: "/compare/superset-vs-claude-squad",
			rows: [
				{
					label: "Desktop app",
					paradev: yes("macOS and Linux"),
					competitor: no("Terminal app (TUI) for macOS and Linux"),
				},
				{
					label: "Any CLI agent",
					paradev: yes(ANY_AGENT_NOTE),
					competitor: yes(
						"Claude Code, Codex, Gemini, Aider, OpenCode, Amp and custom agents",
					),
				},
				{
					label: "A Git worktree per task",
					paradev: yes(),
					competitor: yes("With a tmux session per agent"),
				},
				{
					label: "Diffs, PR checks and merge in the app",
					paradev: yes(),
					competitor: no("In the agent or your editor"),
				},
				{
					label: "Remote machines and cloud",
					paradev: yes("Remote machines on Pro, cloud workspaces on Team"),
					competitor: no("Local"),
				},
				{
					label: "Phone app",
					paradev: yes("iOS and Android, on Pro"),
					competitor: no(),
				},
				{
					label: "Open source",
					paradev: yes("MIT"),
					competitor: yes("AGPL-3.0"),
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
		proofPoints: [
			{
				title: "See which session needs you",
				description:
					"The sidebar and the Workspaces page show which sessions are working and which need your review. On macOS, the dock badge tells you too.",
				media: WORKSPACES,
			},
			{
				title: "Sessions side by side",
				description:
					"Each task gets its own Git worktree, branch and terminal. Start the next one while the others run.",
				media: MULTI_WINDOW,
			},
			REVIEW_PROOF,
		],
		testimonialIds: ["fcoury", "gregpr07", "ericclemmons"],
		faq: [
			{
				question: "Can I keep working in the terminal?",
				answer:
					"Yes. Each workspace has its own terminal, where you run Claude Code or any CLI agent as you do now. Paradev adds the worktree, the branch and the diff review around it.",
			},
			{
				question: "Which agents does it run?",
				answer:
					"Any CLI agent: Claude Code, Codex, Cursor Agent, OpenCode, Gemini CLI, Amp, or a custom agent you add with its launch command.",
			},
			{
				question: "Can I bring my existing worktrees?",
				answer: IMPORT_ANSWER,
			},
			SUBSCRIPTIONS_FAQ,
			FREE_FAQ,
		],
		cta: "Run every agent session in one window.",
	},
} satisfies Record<string, CompetitorLandingCopy>;
