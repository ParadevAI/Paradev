import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, fn, userEvent, within } from "storybook/test";
import { SideChatCopyRow } from "./SideChatCopyRow";

const meta = {
	component: SideChatCopyRow,
	args: { title: "Fix the build", expanded: false, onToggle: fn() },
} satisfies Meta<typeof SideChatCopyRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
	play: async ({ args, canvasElement }) => {
		const toggle = within(canvasElement).getByRole("button", {
			name: i18n._(msg({ message: "Show messages" })),
			expanded: false,
		});
		await userEvent.click(toggle);
		await expect(args.onToggle).toHaveBeenCalledTimes(1);
	},
};

export const Expanded: Story = { args: { expanded: true } };

export const LongTitle: Story = {
	args: {
		title:
			"Move the release workflow to the new runners and keep the old cache keys working",
	},
	decorators: [
		(Story) => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
};

export const Untitled: Story = { args: { title: undefined } };
