import type { Meta, StoryObj } from "@storybook/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { View } from "react-native";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { CloudWorkspaceFilesGoneState } from "./CloudWorkspaceFilesGoneState";

const queryClient = new QueryClient();

const cloudRow = (name: string, branch: string) =>
	({
		id: "6f1c2a9e-4b7d-4e15-9a3c-2d8e5f0b7c41",
		name,
		branch,
	}) as CloudWorkspaceRow;

const meta = {
	title: "workspace/CloudWorkspaceFilesGoneState",
	component: CloudWorkspaceFilesGoneState,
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
	args: { cloud: cloudRow("Fix relay reconnect", "kiet/relay-reconnect") },
} satisfies Meta<typeof CloudWorkspaceFilesGoneState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongBranch: Story = {
	args: {
		cloud: cloudRow(
			"Move every cloud workspace status write into one transaction",
			"kiet/move-cloud-workspace-status-writes-into-one-transaction",
		),
	},
};
