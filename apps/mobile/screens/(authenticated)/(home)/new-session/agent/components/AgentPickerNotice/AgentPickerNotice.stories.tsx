import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { AgentPickerNotice } from "./AgentPickerNotice";

const meta = {
	title: "home/AgentPickerNotice",
	component: AgentPickerNotice,
	args: { message: "Kiet's MacBook Pro is offline", onRetry: null },
} satisfies Meta<typeof AgentPickerNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const HostOffline: Story = {};

export const HostUnchecked: Story = {
	args: {
		message: "Can’t check Kiet's MacBook Pro",
		onRetry: async () => action("retry")(),
	},
};
