import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../../../utils/storyLayout";
import { EmojiMenu } from "./EmojiMenu";

const SUGGESTIONS = [
	{ name: "rocket", emoji: "🚀" },
	{ name: "rotating_light", emoji: "🚨" },
	{ name: "robot_face", emoji: "🤖" },
	{ name: "white_check_mark", emoji: "✅" },
];

const MANY = Array.from({ length: 40 }, (_, index) => ({
	name: `flag_${index + 1}`,
	emoji: "🏳️",
}));

const meta = {
	title: "Chat/EmojiMenu",
	component: EmojiMenu,
	decorators: [paneOf(400)],
	args: {
		suggestions: SUGGESTIONS,
		selectedIndex: 0,
		onHighlight: fn(),
		onSelect: fn(),
	},
} satisfies Meta<typeof EmojiMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstSelected: Story = {};

export const NothingSelected: Story = { args: { selectedIndex: null } };

/** Nothing renders when no emoji matches. */
export const NoMatches: Story = { args: { suggestions: [] } };

export const ManyScrollsToSelection: Story = {
	args: { suggestions: MANY, selectedIndex: 35 },
	play: async ({ canvasElement }) => {
		const list = within(canvasElement).getByRole("listbox");
		const selected = within(list).getByRole("option", { selected: true });
		await expectInside(list, [selected]);
		const listBox = list.getBoundingClientRect();
		const optionBox = selected.getBoundingClientRect();
		await expect(optionBox.bottom).toBeLessThanOrEqual(listBox.bottom + 1);
	},
};

export const PickWithPointer: Story = {
	play: async ({ args, canvasElement }) => {
		const option = within(canvasElement).getByRole("option", {
			name: /robot_face/,
		});
		await userEvent.hover(option);
		await expect(args.onHighlight).toHaveBeenCalledWith(2);
		await userEvent.click(option);
		await expect(args.onSelect).toHaveBeenCalledWith(2);
	},
};

export const LongNameNarrow: Story = {
	decorators: [paneOf(NARROW_PANE / 2)],
	args: {
		suggestions: [
			{ name: `face_with_${"very_long_".repeat(10)}name`, emoji: "🫠" },
			...SUGGESTIONS,
		],
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByRole("option"));
		await expectNoPageScroll(canvasElement);
	},
};
