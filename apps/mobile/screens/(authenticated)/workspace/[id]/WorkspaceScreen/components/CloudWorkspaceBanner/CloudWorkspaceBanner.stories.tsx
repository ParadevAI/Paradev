import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { CloudWorkspaceBanner } from "./CloudWorkspaceBanner";

const meta = {
	title: "workspace/CloudWorkspaceBanner",
	component: CloudWorkspaceBanner,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[160px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		message: "This cloud workspace couldn't start. Try again in a moment.",
		top: 16,
		retrying: false,
		onRetry: action("retry"),
	},
} satisfies Meta<typeof CloudWorkspaceBanner>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The wake failed: the box will not start until a retry succeeds. */
export const NotStarted: Story = {};

export const Retrying: Story = { args: { retrying: true } };

/** Billing refused the wake, for someone who can change the plan. */
export const UsageRefused: Story = {
	args: {
		message: "You've used this month's cloud hours.",
		onManagePlan: action("manage plan"),
	},
};
