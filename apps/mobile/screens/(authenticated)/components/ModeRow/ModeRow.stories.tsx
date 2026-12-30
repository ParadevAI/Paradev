import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { ModeMenuOption } from "@/screens/(authenticated)/utils/modeMenuOptions";
import { ModeRow } from "./ModeRow";

const ASK: ModeMenuOption = {
	id: "default",
	label: "Ask for approval",
	description: "Asks before edits and commands",
	icon: "pause",
	unrestricted: false,
};

const meta = {
	title: "shared/ModeRow",
	component: ModeRow,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<ModeRow {...args} />
		</View>
	),
	args: {
		mode: ASK,
		isSelected: false,
		onPress: action("select"),
		phLabel: "story-mode-row",
	},
} satisfies Meta<typeof ModeRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Selected: Story = { args: { isSelected: true } };

/** Full access takes the warning color. */
export const Unrestricted: Story = {
	args: {
		mode: {
			id: "bypassPermissions",
			label: "Full access",
			description: "Runs everything without asking",
			icon: "warning",
			unrestricted: true,
		},
	},
};

/** A mode the agent named itself, without a description. */
export const NoDescription: Story = {
	args: { mode: { ...ASK, id: "plan", label: "Plan", description: "" } },
};

export const LongText: Story = {
	args: {
		isSelected: true,
		mode: {
			...ASK,
			label: "Approve edits in this workspace and ask for everything else",
			description:
				"Edits files without asking, asks before each command, and asks again when a command writes outside the workspace folder",
		},
	},
};
