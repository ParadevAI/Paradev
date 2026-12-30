import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import type { PullRequestCheck } from "../../../../../../utils/pullRequest";
import { CheckDetail } from "./CheckDetail";

const PASSED: PullRequestCheck = {
	name: "CI / Typecheck",
	status: "COMPLETED",
	conclusion: "SUCCESS",
	isRequired: true,
	startedAt: new Date("2026-08-15T15:30:00Z"),
	completedAt: new Date("2026-08-15T15:33:00Z"),
	detailsUrl: null,
};

const meta = {
	title: "pull-request/CheckDetail",
	component: CheckDetail,
	parameters: { ownsScroll: true },
	args: { check: PASSED, onOpenInGitHub: action("open in GitHub") },
} satisfies Meta<typeof CheckDetail>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Passed: Story = {};

export const Failed: Story = {
	args: {
		check: { ...PASSED, name: "CI / Test", conclusion: "FAILURE" },
		onFixWithAgent: action("fix with agent"),
	},
};

/** No end time and no duration yet. */
export const Running: Story = {
	args: {
		check: {
			...PASSED,
			status: "IN_PROGRESS",
			conclusion: null,
			completedAt: null,
		},
	},
};

export const NeedsAction: Story = {
	args: { check: { ...PASSED, conclusion: "ACTION_REQUIRED" } },
};

/** It never ran, so it has no times. */
export const Skipped: Story = {
	args: {
		check: {
			...PASSED,
			conclusion: "SKIPPED",
			startedAt: null,
			completedAt: null,
		},
	},
};

export const LongName: Story = {
	args: {
		check: {
			...PASSED,
			name: "Release / Build desktop app for macOS arm64 and upload source maps",
		},
	},
};
