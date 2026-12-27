import type { Meta, StoryObj } from "@storybook/react-native";
import { UpdateRequiredScreen } from "./UpdateRequiredScreen";

const meta = {
	title: "root/UpdateRequiredScreen",
	component: UpdateRequiredScreen,
	parameters: { fullBleed: true },
	args: {
		message: "This version of Paradev is no longer supported.",
		currentVersion: "1.18.2",
		minimumVersion: "1.21.0",
	},
} satisfies Meta<typeof UpdateRequiredScreen>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongMessage: Story = {
	args: {
		message:
			"This version can no longer reach your hosts. Sessions, terminals and pull requests need the new relay protocol that shipped in 1.21. Update to keep working with your workspaces.",
	},
};
