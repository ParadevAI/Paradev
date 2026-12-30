import type { AgentId } from "../../../AgentLogo";

interface Thread {
	name: string;
	agent: AgentId;
	active?: boolean;
	waiting?: boolean;
	working?: boolean;
	meta?: string;
}

export const THREAD_GROUPS: { name: string; threads: Thread[] }[] = [
	{
		name: "Pinned",
		threads: [
			{
				name: "Settings → modal",
				agent: "claude",
				active: true,
				waiting: true,
			},
			{ name: "Command palette v2", agent: "claude" },
		],
	},
	{
		name: "Working",
		threads: [
			{ name: "Fix flaky auth tests", agent: "claude", working: true },
			{ name: "Linear → PR automation", agent: "claude", working: true },
			{ name: "Nightly dep bumps", agent: "codex", working: true, meta: "↑2" },
		],
	},
	{
		name: "paradev/desktop",
		threads: [
			{ name: "Publish pricing comparison", agent: "codex", waiting: true },
			{ name: "Virtualize PR list", agent: "codex", meta: "↑3" },
			{ name: "Terminal pane perf", agent: "opencode", meta: "#482" },
		],
	},
	{
		name: "paradev/web",
		threads: [
			{ name: "Onboarding copy pass", agent: "codex", waiting: true },
			{ name: "Changelog page", agent: "claude", meta: "↑1" },
			{ name: "Folders in Pages", agent: "codex", meta: "#479" },
		],
	},
	{
		name: "paradev/cloud",
		threads: [
			{ name: "Team usage panel", agent: "claude", meta: "#485" },
			{ name: "Sandbox snapshots", agent: "gemini", meta: "#491" },
			{ name: "Sentry triage → issues", agent: "claude", waiting: true },
		],
	},
];
