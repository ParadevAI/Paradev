import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { MAYA } from "../../../fixtures";
import { OwnerRow } from "./OwnerRow";

const meta = {
	title: "shared/OwnerRow",
	component: OwnerRow,
	parameters: { fullBleed: true },
	args: { owner: MAYA, isYou: false },
	render: (args) => (
		<View className="px-4">
			<OwnerRow {...args} />
		</View>
	),
} satisfies Meta<typeof OwnerRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const You: Story = { args: { isYou: true } };
