import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { DrawerHomeRow } from "./DrawerHomeRow";

const meta = {
	title: "shared/DrawerHomeRow",
	component: DrawerHomeRow,
	parameters: { fullBleed: true },
	args: { onPress: action("press") },
} satisfies Meta<typeof DrawerHomeRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
