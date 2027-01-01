import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { CloudWorkspaceProvisioningState } from "./CloudWorkspaceProvisioningState";

const PROVISIONING = {
	id: "6f1c2a9e-4b7d-4e15-9a3c-2d8e5f0b7c41",
	name: "Hide archived workspaces",
	branch: "kiet/hide-archived-workspaces",
	status: "provisioning",
	deletedAt: null,
} as CloudWorkspaceRow;

/** The archived, failed, files-gone and unreachable views call the API when pressed, so they have no story. */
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
		cloud: PROVISIONING,
		unreachable: false,
		onRetry: action("retry"),
	},
} satisfies Meta<typeof CloudWorkspaceProvisioningState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Starting: Story = {};
