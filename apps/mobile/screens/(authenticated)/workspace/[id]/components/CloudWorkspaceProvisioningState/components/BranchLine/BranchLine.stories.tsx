import type { Meta, StoryObj } from "@storybook/react-native";
import { BranchLine } from "./BranchLine";

const meta = {
	title: "workspace/BranchLine",
	component: BranchLine,
	args: { branch: "kiet/relay-reconnect" },
} satisfies Meta<typeof BranchLine>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongBranch: Story = {
	args: {
		branch:
			"kiet/move-cloud-workspace-status-writes-into-one-transaction-for-wake-stop-archive",
	},
};
