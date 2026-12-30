import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import type { PullRequestCheck } from "../../../../../../utils/pullRequest";
import { ChecksList } from "./ChecksList";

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
	title: "pull-request/ChecksList",
	component: ChecksList,
	parameters: { ownsScroll: true },
	args: {
		checks: [
			{ ...PASSED, name: "CI / Test", conclusion: "FAILURE" },
			{
				...PASSED,
				name: "Deploy Preview / Mobile",
				status: "IN_PROGRESS",
				conclusion: null,
				completedAt: null,
			},
			PASSED,
			{ ...PASSED, name: "Sherif", conclusion: "SKIPPED" },
		],
		onOpenCheck: action("open check"),
	},
} satisfies Meta<typeof ChecksList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Mixed: Story = {};

export const AllPassed: Story = {
	args: { checks: [PASSED, { ...PASSED, name: "CI / Lint" }] },
};

export const NoChecks: Story = { args: { checks: [] } };
