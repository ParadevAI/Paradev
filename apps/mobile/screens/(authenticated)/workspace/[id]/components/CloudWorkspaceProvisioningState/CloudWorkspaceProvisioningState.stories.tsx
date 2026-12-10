import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { CloudWorkspaceProvisioningState } from "./CloudWorkspaceProvisioningState";

function cloudRow(overrides: Partial<CloudWorkspaceRow>): CloudWorkspaceRow {
	return {
		id: "6f1c2a9e-4b7d-4e15-9a3c-2d8e5f0b7c41",
		name: "Hide archived workspaces",
		branch: "kiet/hide-archived-workspaces",
		status: "provisioning",
		deletedAt: null,
		...overrides,
	} as CloudWorkspaceRow;
}

const meta = {
	title: "workspace/CloudWorkspaceProvisioningState",
	component: CloudWorkspaceProvisioningState,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[520px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		cloud: cloudRow({}),
		unreachable: false,
		onRetry: action("retry"),
	},
} satisfies Meta<typeof CloudWorkspaceProvisioningState>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The provider is still creating the sandbox. */
export const CreatingSandbox: Story = {};

/** The sandbox is up; waiting for the workspace to answer. */
export const Connecting: Story = {
	args: { cloud: cloudRow({ status: "awake" }) },
};

export const UntitledWithoutBranch: Story = {
	args: { cloud: cloudRow({ name: "", branch: "" }) },
};

export const LongName: Story = {
	args: {
		cloud: cloudRow({
			name: "Move every cloud workspace status write into one transaction",
			branch:
				"kiet/move-cloud-workspace-status-writes-into-one-transaction-for-wake-stop-archive",
		}),
	},
};
