import type { Meta, StoryObj } from "@storybook/react-native";
import { PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import type { PullRequestReviewer } from "../../../../../../utils/pullRequest";
import { ReviewersList } from "./ReviewersList";

const reviewer = (
	login: string,
	state: PullRequestReviewer["state"],
	avatarUrl: string | null = null,
): PullRequestReviewer => ({ login, avatarUrl, isTeam: false, state });

const meta = {
	title: "pull-request/ReviewersList",
	component: ReviewersList,
	parameters: { ownsScroll: true },
	args: {
		reviewers: [
			reviewer("maya-chen", "CHANGES_REQUESTED"),
			reviewer("Kitenite", "APPROVED", PERSON_PHOTO),
			reviewer("diego", "REQUESTED"),
			reviewer("coderabbitai", "COMMENTED"),
			reviewer("priya", "DISMISSED"),
		],
	},
} satisfies Meta<typeof ReviewersList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const EveryState: Story = {};

export const NoReviewers: Story = { args: { reviewers: [] } };

export const LongLogin: Story = {
	args: {
		reviewers: [
			reviewer("alexandra-konstantinopoulou-williamson-northwind", "REQUESTED"),
		],
	},
};
