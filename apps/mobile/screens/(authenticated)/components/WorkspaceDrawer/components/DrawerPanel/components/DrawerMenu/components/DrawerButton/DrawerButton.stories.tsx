import type { Meta, StoryObj } from "@storybook/react-native";
import { Search } from "lucide-react-native";
import { action } from "storybook/actions";
import { DrawerButton } from "./DrawerButton";

const meta = {
	title: "shared/DrawerButton",
	component: DrawerButton,
	args: {
		icon: Search,
		accessibilityLabel: "Search workspaces",
		onPress: action("press"),
		phLabel: "drawer-search",
	},
} satisfies Meta<typeof DrawerButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
