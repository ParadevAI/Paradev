import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { CloudWorkspaceRefusedState } from "./CloudWorkspaceRefusedState";

const meta = {
	title: "workspace/CloudWorkspaceRefusedState",
	component: CloudWorkspaceRefusedState,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[560px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		title: "Cloud usage limit reached",
		message:
			"Cloud workspaces can't start until the allowance resets on Dec 19, 2:52 PM.",
		retrying: false,
		onRetry: action("retry"),
	},
} satisfies Meta<typeof CloudWorkspaceRefusedState>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A storefront that may not link to billing: nothing to do but wait or retry. */
export const UsageLimit: Story = {};

/** A storefront that may link to billing. */
export const UsageLimitWithManagePlan: Story = {
	args: { onManagePlan: action("manage plan") },
};

/** A server that sends no reset time. */
export const UsageLimitWithoutResetTime: Story = {
	args: { message: "Cloud usage is used up for this period." },
};

export const NotIncludedInPlan: Story = {
	args: {
		title: "Not included in your plan",
		message: "Cloud workspaces are not included in your plan.",
		onManagePlan: action("manage plan"),
	},
};

export const Retrying: Story = { args: { retrying: true } };
