import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	NARROW_PANE_PX,
	Pane,
	storyPane,
	WIDE_PANE_PX,
} from "../../../../utils/messageRowStories";
import { LONG_TEXT, LONG_WORD, SHORT_TEXT } from "../../fixtures";
import { UserMessageEditor } from "./UserMessageEditor";

const meta = {
	component: UserMessageEditor,
	args: { initialText: SHORT_TEXT, onCancel: fn(), onSubmit: fn() },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<Story />
			</Pane>
		),
	],
} satisfies Meta<typeof UserMessageEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Enter sends the edited text. */
export const SubmitWithEnter: Story = {
	args: { onSubmit: fn() },
	play: async ({ args, canvasElement }) => {
		await expect(within(canvasElement).getByRole("textbox")).toHaveFocus();
		await userEvent.keyboard(" today{Enter}");
		await expect(args.onSubmit).toHaveBeenCalledWith(`${SHORT_TEXT} today`);
	},
};

export const CancelWithEscape: Story = {
	args: { onCancel: fn() },
	play: async ({ args }) => {
		await userEvent.keyboard("{Escape}");
		await expect(args.onCancel).toHaveBeenCalledTimes(1);
	},
};

/** Blank text cannot be sent. */
export const Blank: Story = {
	args: { initialText: "   " },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Send" }),
		).toBeDisabled();
	},
};

export const LongTextNarrow: Story = {
	args: { initialText: `${LONG_TEXT}\n\n${LONG_TEXT}\n\n${LONG_TEXT}` },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		await expect(
			within(canvasElement).getByRole("button", { name: "Send" }),
		).toBeVisible();
		expectNoPageScroll();
	},
};

export const LongWordNarrow: Story = {
	args: { initialText: LONG_WORD },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const Wide: Story = {
	args: { initialText: LONG_TEXT },
	parameters: { paneWidth: WIDE_PANE_PX },
};
