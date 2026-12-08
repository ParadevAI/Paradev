import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectBreaksAtSeparators,
	expectNoLoneSeparatorLine,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, userEvent, within } from "storybook/test";
import {
	expectContentInside,
	expectMinWidth,
	expectNoPageScroll,
	NARROW_PANE_PX,
	Pane,
	storyPane,
	WIDE_PANE_PX,
} from "../../../../utils/messageRowStories";
import { LONG_TEXT, LONG_WORD } from "../../fixtures";
import { QuotedReplyBlock } from "./QuotedReplyBlock";

const SHORT = "The submit handler reads a stale ref.";
const MANY_LINES = Array.from(
	{ length: 9 },
	(_, index) => `Step ${index + 1}: check the address field before submit.`,
).join("\n");

const meta = {
	component: QuotedReplyBlock,
	args: { text: SHORT },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<div className="flex flex-col items-end">
					<Story />
				</div>
			</Pane>
		),
	],
} satisfies Meta<typeof QuotedReplyBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Short: no "Show more". */
export const Short: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("button")).toBeNull();
	},
};

/** Over four lines: cut, with "Show more". */
export const Clipped: Story = {
	args: { text: MANY_LINES },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", { name: "Show more" }),
		).toHaveAttribute("aria-expanded", "false");
	},
};

export const Expanded: Story = {
	args: { text: MANY_LINES },
	play: async ({ canvasElement }) => {
		const toggle = await within(canvasElement).findByRole("button", {
			name: "Show more",
		});
		toggle.focus();
		await userEvent.keyboard("{Enter}");
		await expect(
			within(canvasElement).getByRole("button", { name: "Show less" }),
		).toBeVisible();
	},
};

export const LongTextNarrow: Story = {
	args: { text: `${LONG_TEXT} ${LONG_TEXT}` },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		expectContentInside(pane);
		expectMinWidth(pane.querySelector("[data-quoted-reply]") as Element, 200);
		expectNoPageScroll();
	},
};

/** An unbroken path wraps inside the pane and is still cut at four lines. */
export const LongWordNarrow: Story = {
	args: { text: LONG_WORD },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const quote = pane.querySelector("[data-quoted-reply]") as Element;
		expectSoundLayout(quote, pane);
		expectMinWidth(quote, 200);
		expectBreaksAtSeparators(quote.querySelector("p") as Element);
		await expect(
			await within(canvasElement).findByRole("button", { name: "Show more" }),
		).toBeVisible();
	},
};

/**
 * A segment can fit a line while the segment and its `/` do not. The `/` must
 * not go to the next line alone at any pane width up to 320 px.
 */
export const ExpandedPathNarrow: Story = {
	args: {
		text: "src/renderer/routes/settingsPanels/advancedConfigurationOptions/experimentalFeatureToggles/exponentialBackoffRetryPolicyWithJitterAndCircuitBreakerSupportConfigurationPanel.tsx",
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", { name: "Show more" }),
		);
		const pane = storyPane(canvasElement);
		const text = pane.querySelector("[data-quoted-reply] p") as Element;
		for (let width = 160; width <= NARROW_PANE_PX; width++) {
			pane.style.width = `${width}px`;
			expectNoLoneSeparatorLine(text);
		}
	},
};

export const LongTextWide: Story = {
	args: { text: `${LONG_TEXT} ${LONG_TEXT}` },
	parameters: { paneWidth: WIDE_PANE_PX },
};
