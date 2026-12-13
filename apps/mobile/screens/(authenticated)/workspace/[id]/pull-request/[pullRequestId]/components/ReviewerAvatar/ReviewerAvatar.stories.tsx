import type { Meta, StoryObj } from "@storybook/react-native";
import { SECOND_PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import { ReviewerAvatar } from "./ReviewerAvatar";

const meta = {
	title: "pull-request/ReviewerAvatar",
	component: ReviewerAvatar,
	args: {
		reviewer: {
			login: "Kitenite",
			avatarUrl: null,
			isTeam: false,
			state: "REQUESTED",
		},
	},
} satisfies Meta<typeof ReviewerAvatar>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No photo: the first letter of the login. */
export const Initial: Story = {};

export const Photo: Story = {
	args: {
		reviewer: {
			login: "Kitenite",
			avatarUrl: SECOND_PERSON_PHOTO,
			isTeam: false,
			state: "APPROVED",
		},
	},
};

export const Team: Story = {
	args: {
		reviewer: {
			login: "mobile-reviewers",
			avatarUrl: null,
			isTeam: true,
			state: "REQUESTED",
		},
	},
};

/** A reviewer who has not acted yet, shown faded. */
export const Dimmed: Story = { args: { dimmed: true } };

export const Large: Story = { args: { size: 44 } };
