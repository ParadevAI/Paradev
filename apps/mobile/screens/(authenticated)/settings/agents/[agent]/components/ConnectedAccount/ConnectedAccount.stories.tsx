import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ConnectedAccount } from "./ConnectedAccount";

const meta = {
	title: "settings/ConnectedAccount",
	component: ConnectedAccount,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-5">
				<Story />
			</View>
		),
	],
	args: {
		summary: "work@example.com",
		manual: false,
		removing: false,
		onChange: action("change"),
		onRemove: action("remove"),
	},
} satisfies Meta<typeof ConnectedAccount>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Account: Story = {};
export const LongName: Story = {
	args: {
		summary: "platform-engineering-shared-account@subsidiary.example.com",
	},
};
export const Manual: Story = { args: { manual: true, summary: "Manual" } };
export const Removing: Story = { args: { removing: true } };
