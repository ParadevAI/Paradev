import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { DevSignInButtons } from "./DevSignInButtons";

const meta = {
	title: "auth/DevSignInButtons",
	component: DevSignInButtons,
	parameters: { fullBleed: true },
	args: {
		isLoading: false,
		error: null,
		onLocalAdmin: action("local admin"),
		onEmail: action("email"),
	},
} satisfies Meta<typeof DevSignInButtons>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SigningIn: Story = { args: { isLoading: true } };

export const Failed: Story = {
	args: {
		error: "Could not reach the server. Check your connection and try again.",
	},
};
