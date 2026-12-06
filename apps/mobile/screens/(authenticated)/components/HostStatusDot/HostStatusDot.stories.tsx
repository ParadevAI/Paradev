import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { HostStatusDot } from "./HostStatusDot";

const meta = {
	title: "shared/HostStatusDot",
	component: HostStatusDot,
	args: { isOnline: true },
	render: (args) => (
		<View className="flex-row items-center gap-2">
			<HostStatusDot {...args} />
			<Text className="text-sm">kiets-macbook-pro</Text>
		</View>
	),
} satisfies Meta<typeof HostStatusDot>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Online: Story = {};

export const Offline: Story = { args: { isOnline: false } };
