import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	NARROW_PANE_PX,
	Pane,
	storyPane,
	WIDE_PANE_PX,
} from "../../../../utils/messageRowStories";
import { LONG_WORD, STACK_TRACE } from "../../fixtures";
import { PastedTextBlock } from "./PastedTextBlock";

const LONG_LOG = Array.from(
	{ length: 120 },
	(_, index) =>
		`[14:32:${String(index % 60).padStart(2, "0")}] GET /api/checkout/address?step=${index} 200 in ${index * 3}ms`,
).join("\n");

const meta = {
	component: PastedTextBlock,
	args: { text: STACK_TRACE },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<div className="flex flex-col items-end">
					<Story />
				</div>
			</Pane>
		),
	],
} satisfies Meta<typeof PastedTextBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

/** The text opens from the keyboard and the button says it is open. */
export const Open: Story = {
	play: async ({ canvasElement }) => {
		const toggle = within(canvasElement).getByRole("button", {
			name: "Show text",
		});
		toggle.focus();
		await userEvent.keyboard("{Enter}");
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await expect(storyPane(canvasElement).querySelector("pre")).toBeVisible();
	},
};

export const SingleLine: Story = {
	args: { text: 'error: relation "order_addresses" does not exist' },
};

export const LongLogOpenNarrow: Story = {
	args: { text: LONG_LOG },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Show text" }),
		);
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const LongWordNarrow: Story = {
	args: { text: LONG_WORD },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const OpenWide: Story = {
	args: { text: LONG_LOG },
	parameters: { paneWidth: WIDE_PANE_PX },
	play: Open.play,
};
