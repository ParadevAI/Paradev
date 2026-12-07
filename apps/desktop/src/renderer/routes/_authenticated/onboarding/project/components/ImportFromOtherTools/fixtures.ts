import type { ExternalWorktreeOffer } from "./hooks/useExternalWorktrees";

export const conductorOffer: ExternalWorktreeOffer = {
	repos: [
		{
			repoPath: "/Users/maya/code/checkout-service",
			name: "checkout-service",
			worktrees: [
				{
					path: "/Users/maya/conductor/workspaces/checkout-service/lisbon",
					branch: "maya/retry-failed-webhooks",
					source: "conductor",
				},
			],
		},
	],
	sources: ["conductor"],
	worktreeCount: 1,
	toolNames: "Conductor",
};

export const multiToolOffer: ExternalWorktreeOffer = {
	repos: [
		{
			repoPath: "/Users/maya/code/checkout-service",
			name: "checkout-service",
			worktrees: [
				{
					path: "/Users/maya/conductor/workspaces/checkout-service/lisbon",
					branch: "maya/retry-failed-webhooks",
					source: "conductor",
				},
				{
					path: "/Users/maya/.t3/worktrees/checkout-service/tax-rounding",
					branch: "fix/tax-rounding-for-eu-orders",
					source: "t3code",
				},
			],
		},
		{
			repoPath: "/Users/maya/code/design-system",
			name: "design-system",
			worktrees: [
				{
					path: "/Users/maya/orca/worktrees/design-system/date-picker",
					branch: "feat/date-range-picker-keyboard-support",
					source: "orca",
				},
				{
					path: "/Users/maya/.claude-squad/worktrees/design-system-tokens",
					branch: "chore/update-color-tokens",
					source: "claude-squad",
				},
			],
		},
	],
	sources: ["conductor", "t3code", "orca", "claude-squad"],
	worktreeCount: 4,
	toolNames: "Conductor, T3 Code, Orca, and Claude Squad",
};
