import { COMPANY } from "@superset/shared/constants";
import type { LandingCopy } from "./copy";

export interface AdMedia {
	src: string;
	width: number;
	height: number;
	alt: string;
	/** CSS object-position, also the zoom origin. */
	focus?: string;
	zoom?: number;
}

export interface AdProofPoint {
	title: string;
	description: string;
	media: AdMedia;
}

export interface AdComparisonCell {
	yes: boolean;
	note?: string;
}

export interface AdComparisonRow {
	label: string;
	paradev: AdComparisonCell;
	competitor: AdComparisonCell;
}

export interface AdSwitchStep {
	title: string;
	detail: string;
}

export interface AdComparison {
	competitor: string;
	sourceHref: string;
	rows: AdComparisonRow[];
	steps: AdSwitchStep[];
	guide: { label: string; href: string };
}

export interface AdFaqItem {
	question: string;
	answer: string;
	link?: { label: string; href: string };
}

export interface AdLandingCopy
	extends Pick<
		LandingCopy,
		"lead" | "emphasis" | "title" | "description" | "indexable"
	> {
	subheadline: string;
	hero: AdMedia;
	comparison?: AdComparison;
	proofPoints: [AdProofPoint, AdProofPoint, AdProofPoint];
	testimonialIds: [string, string, string];
	faq: AdFaqItem[];
	cta: string;
}

const SESSION_AND_DIFF: AdMedia = {
	src: "/changelog/2026-11-01-right-pane-hero.png",
	width: 2200,
	height: 1272,
	alt: "Paradev with a Claude Code session on the left and the diff it made on the right",
	focus: "20% 35%",
	zoom: 1.4,
};

const WORKSPACES: AdMedia = {
	src: "/changelog/2026-08-16-workspaces-hero.png",
	width: 2200,
	height: 1430,
	alt: "The Workspaces page listing agent sessions, each on its own branch, grouped into working and needs review",
	focus: "57% 30%",
	zoom: 1.5,
};

const REVIEW_AND_MERGE: AdMedia = {
	src: "/changelog/2026-09-13-pr-pane-hero.png",
	width: 2200,
	height: 1272,
	alt: "A pull request open in Paradev, with its description, changed files and the Merge button",
	focus: "35% 25%",
	zoom: 1.45,
};

const REVIEW_PROOF: AdProofPoint = {
	title: "Review and merge in the app",
	description:
		"Read the diff, check the PR and its checks, then merge without leaving the window.",
	media: REVIEW_AND_MERGE,
};

const yes = (note?: string): AdComparisonCell => ({ yes: true, note });
const no = (note?: string): AdComparisonCell => ({ yes: false, note });

const FREE_FAQ: AdFaqItem = {
	question: "Is it free?",
	answer:
		"Yes, for one user: local workspaces, the desktop app and the CLI are free, and the code is open source (MIT). Pro adds remote access, automations, Slack and Linear, and the phone app.",
	link: { label: "See pricing", href: "/pricing" },
};

export const adLandingCopy = {
	"claude-code-gui": {
		lead: "A Desktop App",
		emphasis: "for Claude Code",
		description:
			"Run Claude Code sessions side by side, each in its own Git worktree. Review the diff and merge in one window. Open source (MIT), for macOS and Linux.",
		subheadline:
			"Run Claude Code sessions side by side, each in its own Git worktree. Review the diff and merge in one window.",
		hero: SESSION_AND_DIFF,
		proofPoints: [
			{
				title: "Sessions side by side",
				description:
					"Each Claude Code session gets its own Git worktree, branch and terminal. Start the next task while the others run.",
				media: {
					src: "/changelog/2026-08-23-multi-window.png",
					width: 2200,
					height: 1272,
					alt: "Two Paradev windows side by side, each with an agent session on its own branch",
					focus: "50% 45%",
					zoom: 1.2,
				},
			},
			{
				title: "See which session needs you",
				description:
					"The sidebar and the Workspaces page show which sessions are working and which need your review. On macOS, the dock badge tells you too.",
				media: WORKSPACES,
			},
			REVIEW_PROOF,
		],
		testimonialIds: ["gregpr07", "fcoury", "charlielamb"],
		faq: [
			{
				question: "Does it work with my Claude Code subscription?",
				answer:
					"Yes. Paradev runs the Claude Code CLI you already use, on your own subscription or API key. Paradev never proxies model calls, and your provider bills you directly.",
			},
			{
				question: "Does it replace Claude Code?",
				answer:
					"No. Claude Code is still the agent. Paradev is the desktop app around it: each session gets its own worktree, branch and terminal, and you review the diff and merge from one window.",
			},
			{
				question: "Does it run on macOS and Windows?",
				answer:
					"The desktop app runs on macOS and Linux. Windows is not available yet.",
			},
			{
				question: "Can I run Codex or other agents too?",
				answer:
					"Yes. Paradev works with any CLI agent, including Codex, OpenCode, Cursor Agent and Gemini CLI. Pick a different agent for each task.",
			},
			FREE_FAQ,
		],
		cta: "Run every Claude Code session in one window.",
	},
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
					paradev: yes(
						"Claude Code, Codex, Cursor Agent, OpenCode, Gemini CLI, Amp and any CLI you add",
					),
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
					label: "Cloud workspaces",
					paradev: yes("Team plan"),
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
				{
					title: "Download Paradev",
					detail: "Free for one user. macOS and Linux.",
				},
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
			{
				title: "Any CLI agent",
				description:
					"Claude Code, Codex, Cursor Agent, OpenCode, Gemini CLI, Amp and more are built in. Add any other CLI agent with its launch command.",
				media: {
					src: "/changelog/2026-08-02-add-agent-picker.png",
					width: 2200,
					height: 1347,
					alt: "The Add agent list in Paradev settings, with the launch command of a custom agent",
					focus: "30% 40%",
					zoom: 1.15,
				},
			},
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
			{
				question: "Do my agent subscriptions carry over?",
				answer:
					"Yes. Agents run on your own subscriptions and API keys. Paradev never proxies model calls.",
			},
			{
				question: "Does it run on Linux and Windows?",
				answer:
					"The desktop app runs on macOS and Linux. Windows is not available yet.",
			},
			FREE_FAQ,
		],
		cta: "Run any CLI agent in its own worktree.",
	},
} satisfies Record<string, AdLandingCopy>;
