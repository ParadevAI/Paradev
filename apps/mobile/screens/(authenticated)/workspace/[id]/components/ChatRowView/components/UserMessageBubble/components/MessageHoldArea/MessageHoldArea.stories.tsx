import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { Text } from "@/components/ui/text";
import { MessageHoldArea } from "./MessageHoldArea";

const meta = {
	title: "workspace/MessageHoldArea",
	component: MessageHoldArea,
	args: {
		actions: [
			{ label: "Copy message", onPress: action("copy") },
			{ label: "Edit message", onPress: action("edit") },
		],
		children: <Text>Hide archived workspaces from the list endpoint.</Text>,
	},
} satisfies Meta<typeof MessageHoldArea>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Holding it opens the menu; on the web it is plain content. */
export const Default: Story = {};

/** Nothing to offer: holding it does nothing. */
export const NoActions: Story = { args: { actions: [] } };
