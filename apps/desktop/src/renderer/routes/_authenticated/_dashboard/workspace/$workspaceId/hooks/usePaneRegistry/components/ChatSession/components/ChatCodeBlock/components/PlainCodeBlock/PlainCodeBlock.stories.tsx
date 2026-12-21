import type { Meta, StoryObj } from "@storybook/react-vite";
import { withPierreWorkerPool } from "renderer/lib/storybook/withPierreWorkerPool";
import { useMarkdownPreferencesStore } from "renderer/stores/markdown-preferences";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
	withAppTheme,
} from "../../../../utils/chatStoryKit";
import {
	LONG_LINE,
	LONG_PATH,
	TS_SNIPPET,
	UNBROKEN_WORD,
} from "../../fixtures";
import { PlainCodeBlock } from "./PlainCodeBlock";

const meta = {
	component: PlainCodeBlock,
	decorators: [withAppTheme, paneOf(640), withPierreWorkerPool],
	beforeEach: () => {
		useMarkdownPreferencesStore.setState({ wrapCodeBlocks: false });
	},
	args: { fence: { language: "ts", file: null }, text: TS_SNIPPET },
} satisfies Meta<typeof PlainCodeBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Language: Story = {};

export const Unmarked: Story = {
	args: { fence: { language: null, file: null }, text: "bun install" },
};

export const Copied: Story = {
	play: async ({ canvasElement }) => {
		const writeText = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Copy code" }));
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Copied" })).toBeVisible(),
		);
		await expect(writeText).toHaveBeenCalledWith(TS_SNIPPET);
	},
};

export const WrapByKeyboard: Story = {
	args: { text: LONG_LINE },
	play: async ({ canvasElement }) => {
		await userEvent.tab();
		const wrap = within(canvasElement).getByRole("button", {
			name: "Wrap lines",
		});
		await expect(wrap).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(wrap).toHaveAttribute("aria-pressed", "true");
	},
};

export const LongPathAndWordNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		fence: {
			language: null,
			file: {
				path: LONG_PATH,
				fileName: "exponentialBackoffWithJitterAndCeiling.ts",
				href: `${LONG_PATH}:1`,
			},
		},
		text: UNBROKEN_WORD,
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const block = pane.querySelector<HTMLElement>("[data-chat-code-block]");
		if (!block) throw new Error("no block");
		await expectInside(pane, [block]);
		await expectInside(block, within(block).getAllByRole("button"));
		await expectNoPageScroll(canvasElement);
	},
};

export const Wide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
	args: { text: LONG_LINE },
};
