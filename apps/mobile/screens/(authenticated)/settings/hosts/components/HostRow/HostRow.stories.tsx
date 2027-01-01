import type { Meta, StoryObj } from "@storybook/react-native";
import { HostRow } from "./HostRow";

const meta = {
	title: "settings/HostRow",
	component: HostRow,
	args: {
		name: "Kiet's MacBook Pro",
		isOnline: false,
		presenceStatus: "ready",
		isLast: true,
	},
} satisfies Meta<typeof HostRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Online: Story = { args: { isOnline: true } };

export const Offline: Story = {};

export const Checking: Story = { args: { presenceStatus: "pending" } };

export const Unchecked: Story = { args: { presenceStatus: "unavailable" } };
