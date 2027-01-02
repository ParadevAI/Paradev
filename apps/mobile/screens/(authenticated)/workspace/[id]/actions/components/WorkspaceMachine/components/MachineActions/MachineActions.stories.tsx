import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { MachineActions } from "./MachineActions";

const meta = {
	title: "workspace/MachineActions",
	component: MachineActions,
	parameters: { fullBleed: true },
	args: {
		sizeName: "Large",
		awake: true,
		busy: false,
		onResize: action("resize"),
		onRestart: action("restart"),
		onSleep: action("sleep"),
	},
	render: (args) => (
		<View className="px-6">
			<MachineActions {...args} />
		</View>
	),
} satisfies Meta<typeof MachineActions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Awake: Story = {};

/** Already asleep: there is nothing to put to sleep. */
export const Asleep: Story = { args: { awake: false } };

export const Busy: Story = { args: { busy: true } };
