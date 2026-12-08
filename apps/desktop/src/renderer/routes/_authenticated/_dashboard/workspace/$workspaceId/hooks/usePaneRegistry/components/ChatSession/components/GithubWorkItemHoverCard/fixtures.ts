import type { GithubWorkItemGlance } from "./components/GithubWorkItemCard";

export const NOW_MS = Date.UTC(2026, 11, 7, 12, 0, 0);

/** Freezes `Date.now` so "updated 3 hours ago" reads the same on every run. */
export function freezeNow(): () => void {
	const realNow = Date.now;
	Date.now = () => NOW_MS;
	return () => {
		Date.now = realNow;
	};
}

export const PR_URL = "https://github.com/acme/web/pull/4821";
export const ISSUE_URL = "https://github.com/acme/web/issues/4790";

export const OPEN_PR: GithubWorkItemGlance = {
	title: "Add a dark mode toggle to the settings page",
	state: "open",
	draft: false,
	stateReason: null,
	summary:
		"Adds a theme row to Settings → Appearance and saves the choice, so the first paint matches it.",
	author: { login: "dev-avery", avatarUrl: null },
	baseRefName: "main",
	headRefName: "dark-mode-toggle",
	labels: [
		{ name: "design", color: "a2eeef" },
		{ name: "settings", color: "d4c5f9" },
	],
	assignees: [{ login: "dev-avery", avatarUrl: null }],
	updatedAt: new Date(NOW_MS - 3 * 60 * 60 * 1000).toISOString(),
};

export const LONG_LABEL =
	"needs-design-review-before-the-release-branch-is-cut-for-the-next-version";

export const STRESS_PR: GithubWorkItemGlance = {
	...OPEN_PR,
	title:
		"Settings page: keep every card the same height in each locale we ship, wrap long labels, and move the theme switch to the end of the row so it never drops below its label",
	summary:
		"packages/desktop/src/renderer/routes/settings/components/AppearanceCard/components/ThemeToggleRow/ThemeToggleRowWithAVeryLongUnbrokenName.tsx ".repeat(
			3,
		),
	author: {
		login: "a-contributor-with-a-very-long-github-login-name",
		avatarUrl: null,
	},
	baseRefName: "release/2026-12-very-long-release-branch-name-for-the-winter",
	headRefName: "feature/settings-dark-mode-toggle-with-a-very-long-branch-name",
	labels: [
		{ name: LONG_LABEL, color: "fbca04" },
		{ name: "design", color: "a2eeef" },
		{ name: "settings", color: "d4c5f9" },
		{ name: "accessibility", color: "0e8a16" },
		{ name: "i18n", color: "c5def5" },
	],
	assignees: Array.from({ length: 6 }, (_, index) => ({
		login: `reviewer-${index + 1}`,
		avatarUrl: null,
	})),
};
