import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { WorkspaceUpdate } from "./WorkspaceUpdate";

const meta = {
	title: "settings/WorkspaceUpdate",
	component: WorkspaceUpdate,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-5">
				<Story />
			</View>
		),
	],
	args: { failed: false, onRetry: action("retry") },
} satisfies Meta<typeof WorkspaceUpdate>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Updating: Story = {};
export const Failed: Story = { args: { failed: true } };
