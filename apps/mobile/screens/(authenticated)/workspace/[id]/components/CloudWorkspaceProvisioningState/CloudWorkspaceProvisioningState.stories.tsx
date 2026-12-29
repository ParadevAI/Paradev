import type { Meta, StoryObj } from "@storybook/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { CloudWorkspaceProvisioningState } from "./CloudWorkspaceProvisioningState";

const queryClient = new QueryClient();

function cloudRow(overrides: Partial<CloudWorkspaceRow>): CloudWorkspaceRow {
	return {
		id: "6f1c2a9e-4b7d-4e15-9a3c-2d8e5f0b7c41",
		name: "Hide archived workspaces",
		branch: "kiet/hide-archived-workspaces",
		status: "failed",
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
			<QueryClientProvider client={queryClient}>
				<View className="h-[520px] w-full">
					<Story />
				</View>
			</QueryClientProvider>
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

/** The sandbox could not be made. */
export const Failed: Story = {};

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

/** The saved box is gone: start again from the branch, or archive. */
export const FilesGone: Story = {
	args: { cloud: cloudRow({ failureReason: "snapshot_expired" }) },
};

export const Archived: Story = {
	args: { cloud: cloudRow({ status: "archived" }) },
};

/** The box did not wake. */
export const Unreachable: Story = {
	args: { cloud: cloudRow({ status: "asleep" }), wakeFailed: true },
};

export const UnreachableRetrying: Story = {
	args: { ...Unreachable.args, retrying: true },
};
