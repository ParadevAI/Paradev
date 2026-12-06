import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { PullRequestCheck } from "../../../../utils/pullRequest";
import { CheckRow } from "./CheckRow";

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
	title: "pull-request/CheckRow",
	component: CheckRow,
	parameters: { fullBleed: true },
	args: { check: PASSED, onPress: action("open check") },
	render: (args) => (
		<View className="px-4">
			<CheckRow {...args} />
		</View>
	),
} satisfies Meta<typeof CheckRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Passed: Story = {};

export const Failed: Story = {
	args: {
		check: {
			...PASSED,
			name: "CI / Test",
			conclusion: "FAILURE",
			completedAt: new Date("2026-08-15T15:41:00Z"),
		},
	},
};

/** Still running: the icon turns and there is no duration yet. */
export const Running: Story = {
	args: {
		check: {
			...PASSED,
			name: "Deploy Preview / Mobile",
			status: "IN_PROGRESS",
			conclusion: null,
			completedAt: null,
		},
	},
};

export const Skipped: Story = {
	args: {
		check: {
			...PASSED,
			name: "Sherif",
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
			completedAt: new Date("2026-08-15T16:12:00Z"),
		},
	},
};
