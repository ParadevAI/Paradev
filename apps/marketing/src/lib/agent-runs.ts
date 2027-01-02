import type { AgentId } from "@/app/[lang]/components/AgentLogo";
import type { TrackSegment } from "@/app/[lang]/components/StateTrack";

/** One tick is one track cell. */
export const LOOP_TICKS = 90;

export interface AgentRun {
	task: string;
	agent: AgentId;
	agentName: string;
	pullRequest: number;
	past: readonly TrackSegment[];
	upcoming: readonly TrackSegment[];
}

export const AGENT_RUNS: readonly AgentRun[] = [
	{
		task: "Settings → modal",
		agent: "claude",
		agentName: "Claude Code",
		pullRequest: 2841,
		past: [
			["working", 62],
			["attention", 14],
		],
		upcoming: [
			["working", 24],
			["finished", 6],
			["review", 30],
			["merged", 30],
		],
	},
	{
		task: "Command palette v2",
		agent: "codex",
		agentName: "Codex",
		pullRequest: 2838,
		past: [
			["working", 46],
			["finished", 10],
			["working", 12],
			["finished", 4],
			["review", 20],
		],
		upcoming: [
			["review", 11],
			["merged", 79],
		],
	},
	{
		task: "Fix flaky auth tests",
		agent: "opencode",
		agentName: "OpenCode",
		pullRequest: 2843,
		past: [
			["working", 21],
			["attention", 7],
			["working", 40],
		],
		upcoming: [
			["working", 17],
			["finished", 9],
			["review", 64],
		],
	},
	{
		task: "Team usage panel",
		agent: "cursor",
		agentName: "Cursor Agent",
		pullRequest: 2844,
		past: [["working", 52]],
		upcoming: [
			["working", 38],
			["attention", 8],
			["working", 44],
		],
	},
	{
		task: "Changelog page",
		agent: "gemini",
		agentName: "Gemini",
		pullRequest: 2842,
		past: [
			["working", 30],
			["attention", 12],
			["working", 38],
			["finished", 8],
		],
		upcoming: [
			["finished", 7],
			["review", 83],
		],
	},
	{
		task: "Terminal go brrr",
		agent: "vibe",
		agentName: "Mistral Vibe",
		pullRequest: 2836,
		past: [
			["working", 27],
			["finished", 5],
			["review", 19],
			["merged", 45],
		],
		upcoming: [["merged", 90]],
	},
	{
		task: "Publish pricing comparison",
		agent: "kimi",
		agentName: "Kimi Code",
		pullRequest: 2845,
		past: [["working", 36]],
		upcoming: [
			["working", 21],
			["finished", 10],
			["review", 59],
		],
	},
	{
		task: "Onboarding copy pass",
		agent: "pi",
		agentName: "Pi",
		pullRequest: 2847,
		past: [
			["working", 44],
			["finished", 16],
		],
		upcoming: [
			["finished", 14],
			["working", 30],
			["finished", 46],
		],
	},
	{
		task: "Linear → PR automation",
		agent: "devin",
		agentName: "Devin",
		pullRequest: 2848,
		past: [["working", 73]],
		upcoming: [
			["working", 49],
			["attention", 8],
			["working", 33],
		],
	},
	{
		task: "Sentry triage → issues",
		agent: "grok",
		agentName: "Grok",
		pullRequest: 2839,
		past: [
			["working", 25],
			["attention", 11],
			["working", 20],
			["finished", 9],
			["review", 18],
		],
		upcoming: [
			["review", 24],
			["merged", 66],
		],
	},
	{
		task: "Nightly evals",
		agent: "claude",
		agentName: "Claude Code",
		pullRequest: 2849,
		past: [["working", 88]],
		upcoming: [
			["working", 70],
			["finished", 20],
		],
	},
	{
		task: "Rate-limit the public API",
		agent: "codex",
		agentName: "Codex",
		pullRequest: 2846,
		past: [["working", 31]],
		upcoming: [
			["working", 41],
			["finished", 11],
			["review", 38],
		],
	},
];
