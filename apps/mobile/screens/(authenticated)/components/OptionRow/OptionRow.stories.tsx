import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { OptionRow } from "./OptionRow";

const meta = {
	title: "shared/OptionRow",
	component: OptionRow,
	parameters: { fullBleed: true },
	args: {
		label: "Opus 4.5",
		isSelected: false,
		onPress: action("press"),
		phLabel: "new-session-model-row",
	},
	render: (args) => (
		<View className="px-6">
			<OptionRow {...args} />
		</View>
	),
} satisfies Meta<typeof OptionRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Selected: Story = { args: { isSelected: true } };

/** The "Default" row names what the agent picks on its own. */
export const WithDetail: Story = {
	args: { label: "Default", detail: "Sonnet 4.5", isSelected: true },
};

export const LongDetail: Story = {
	args: {
		label: "Default",
		detail: "Whatever the agent chooses for this host and project",
	},
};
