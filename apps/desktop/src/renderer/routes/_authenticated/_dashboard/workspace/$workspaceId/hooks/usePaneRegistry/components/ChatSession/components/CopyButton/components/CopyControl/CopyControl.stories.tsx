import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CopyControl } from "./CopyControl";

const clipboard = {
	copied: false,
	failed: false,
	copyToClipboard: fn(async (_text: string) => {}),
};
const meta = {
	component: CopyControl,
	args: {
		clipboard,
		label: "Copy response",
		showLabel: true,
		text: "The preview is ready.",
	},
} satisfies Meta<typeof CopyControl>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Ready: Story = {};
export const Copied: Story = {
	args: { clipboard: { ...clipboard, copied: true } },
};
export const Failed: Story = {
	args: { clipboard: { ...clipboard, failed: true } },
};
