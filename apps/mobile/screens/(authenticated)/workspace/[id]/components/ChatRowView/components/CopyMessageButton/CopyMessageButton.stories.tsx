import type { Meta, StoryObj } from "@storybook/react-native";
import { CopyMessageButton } from "./CopyMessageButton";

const meta = {
	title: "workspace/CopyMessageButton",
	component: CopyMessageButton,
	args: { text: "Hide archived workspaces from the list endpoint." },
} satisfies Meta<typeof CopyMessageButton>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Pressing it shows a check for a moment. */
export const Default: Story = {};
