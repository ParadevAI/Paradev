import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import type { PullRequestReviewer } from "../../../../../../utils/pullRequest";
import { ReviewersRow } from "./ReviewersRow";

const reviewer = (
	login: string,
	state: PullRequestReviewer["state"],
	avatarUrl: string | null = null,
): PullRequestReviewer => ({ login, avatarUrl, isTeam: false, state });

const meta = {
	title: "pull-request/ReviewersRow",
	component: ReviewersRow,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<ReviewersRow {...args} />
		</View>
	),
	args: { reviewers: [], onPress: action("open reviewers") },
} satisfies Meta<typeof ReviewersRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NoReviewers: Story = {};

export const Waiting: Story = {
	args: {
		reviewers: [
			reviewer("Kitenite", "REQUESTED", PERSON_PHOTO),
			reviewer("maya-rivera", "REQUESTED"),
		],
	},
};

export const Approved: Story = {
	args: { reviewers: [reviewer("Kitenite", "APPROVED", PERSON_PHOTO)] },
};

export const ChangesRequested: Story = {
	args: {
		reviewers: [
			reviewer("maya-rivera", "CHANGES_REQUESTED"),
			reviewer("Kitenite", "REQUESTED", PERSON_PHOTO),
		],
	},
};

export const Commented: Story = {
	args: { reviewers: [reviewer("coderabbitai", "COMMENTED")] },
};

export const Dismissed: Story = {
	args: { reviewers: [reviewer("maya-rivera", "DISMISSED")] },
};

export const LongLogin: Story = {
	args: {
		reviewers: [
			reviewer("alexandra-konstantinopoulou-williamson", "CHANGES_REQUESTED"),
		],
	},
};
