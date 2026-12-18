import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { DevsStripView } from "./DevsStripView";
import { DEV_ROWS, withRow } from "./fixtures";

const meta = {
	component: DevsStripView,
	decorators: [
		(Story) => (
			<div className="w-[280px] bg-background py-2">
				<Story />
			</div>
		),
	],
	args: {
		rows: DEV_ROWS.slice(0, 3),
		workingChatIds: new Set<string>(),
		onOpen: fn(),
	},
} satisfies Meta<typeof DevsStripView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Few: Story = {};

export const Overflowing: Story = { args: { rows: DEV_ROWS } };

export const NeedsYou: Story = {
	args: {
		rows: withRow(1, { unread: 3 }),
		workingChatIds: new Set(["chat-2"]),
	},
};

export const NoDevs: Story = {
	args: { rows: [] },
	play: async ({ canvasElement }) => {
		expect(within(canvasElement).queryByRole("navigation")).toBeNull();
	},
};

export const OpensTheChat: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Eng lead" }),
		);
		expect(args.onOpen).toHaveBeenCalledWith("chat-1");
	},
};
