import type { Meta, StoryObj } from "@storybook/react-native";
import { ChevronLeft, Plus } from "lucide-react-native";
import { action } from "storybook/actions";
import { StripControl } from "./StripControl";

const meta = {
	title: "modules/StripControl",
	component: StripControl,
	args: { icon: Plus, label: "New session", onPress: action("press") },
} satisfies Meta<typeof StripControl>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The chevron that tabs scroll beneath. */
export const Opaque: Story = {
	args: { icon: ChevronLeft, label: "Scroll to start", opaque: true },
};
