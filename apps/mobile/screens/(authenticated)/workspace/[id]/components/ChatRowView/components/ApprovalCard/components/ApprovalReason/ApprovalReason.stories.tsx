import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { ApprovalReason } from "./ApprovalReason";

const meta = {
	title: "workspace/ApprovalReason",
	component: ApprovalReason,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		command: false,
		deletion: false,
		reason: "The file is outside the workspace and the agent wants to edit it.",
		unrestricted: false,
	},
} satisfies Meta<typeof ApprovalReason>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Command: Story = { args: { command: true } };

/** Says what can go wrong in place of the agent's own warning. */
export const Deletion: Story = {
	args: {
		command: true,
		deletion: true,
		reason:
			"Dangerous rm operation on possibly-empty variable path: $dir/tmp in `rm -rf $dir/tmp`",
	},
};

/** Full access without a reason from the agent. */
export const FullAccess: Story = {
	args: { reason: undefined, unrestricted: true },
};
