import type { Meta, StoryObj } from "@storybook/react-native";
import { PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import type { PullRequestReviewer } from "../../../../../../../../utils/pullRequest";
import { ReviewerAvatarStack } from "./ReviewerAvatarStack";

const reviewer = (
	login: string,
	state: PullRequestReviewer["state"],
	avatarUrl: string | null = null,
): PullRequestReviewer => ({ login, avatarUrl, isTeam: false, state });

const meta = {
	title: "pull-request/ReviewerAvatarStack",
	component: ReviewerAvatarStack,
	args: {
		reviewers: [
			reviewer("Kitenite", "APPROVED", PERSON_PHOTO),
			reviewer("maya-rivera", "REQUESTED"),
		],
	},
} satisfies Meta<typeof ReviewerAvatarStack>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The faded face was asked and has not answered. */
export const Default: Story = {};

/** Past three faces, the rest is a count. */
export const Overflow: Story = {
	args: {
		reviewers: [
			reviewer("Kitenite", "APPROVED", PERSON_PHOTO),
			reviewer("maya-rivera", "COMMENTED"),
			reviewer("diego", "REQUESTED"),
			reviewer("priya", "REQUESTED"),
			reviewer("sam", "REQUESTED"),
		],
	},
};
