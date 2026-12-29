import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { EmailSignInLink } from "./EmailSignInLink";

const meta = {
	title: "auth/EmailSignInLink",
	component: EmailSignInLink,
	args: { onError: action("error") },
} satisfies Meta<typeof EmailSignInLink>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
