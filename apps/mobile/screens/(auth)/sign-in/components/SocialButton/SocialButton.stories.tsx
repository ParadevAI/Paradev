import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { SocialButton } from "./SocialButton";

const meta = {
	title: "auth/SocialButton",
	component: SocialButton,
	args: {
		provider: "apple",
		className: "w-4/5 max-w-sm",
		onPress: action("press"),
	},
	argTypes: {
		provider: { control: "select", options: ["apple", "github", "google"] },
	},
} satisfies Meta<typeof SocialButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Apple: Story = {};

export const GitHub: Story = { args: { provider: "github" } };

export const Google: Story = { args: { provider: "google" } };

export const Disabled: Story = { args: { provider: "github", disabled: true } };
