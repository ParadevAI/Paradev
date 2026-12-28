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
	MANY_LINES,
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
		const canvas = within(canvasElement);
		const wrap = canvas.getByRole("button", { name: "Wrap lines" });
		const copy = canvas.getByRole("button", { name: "Copy code" });
		if (
			matchMedia(
				"(hover: hover) and (pointer: fine) and (not (any-pointer: coarse))",
			).matches &&
			!wrap.closest("[data-chat-code-block]")?.matches(":hover")
		) {
			await expect(wrap).not.toBeVisible();
			await expect(copy).not.toBeVisible();
		}
		await userEvent.tab();
		await expect(wrap).toHaveFocus();
		await expect(wrap).toBeVisible();
		await expect(copy).toBeVisible();
		await userEvent.keyboard("{Enter}");
		await expect(wrap).toHaveAttribute("aria-pressed", "true");
		await userEvent.tab();
		await expect(copy).toHaveFocus();
		await expect(wrap).toBeVisible();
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

export const CopyLongBlockFromBottom: Story = {
	args: { text: MANY_LINES },
	play: async ({ canvasElement }) => {
		const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		const buttons = () => canvas.getAllByRole("button", { name: "Copy code" });
		await waitFor(() => expect(buttons()).toHaveLength(2));
		const [top, bottom] = buttons();
		if (
			matchMedia(
				"(hover: hover) and (pointer: fine) and (not (any-pointer: coarse))",
			).matches
		) {
			await expect(top).not.toBeVisible();
			await expect(bottom).not.toBeVisible();
		}
		top.focus();
		await expect(top).toBeVisible();
		await userEvent.tab();
		await expect(bottom).toHaveFocus();
		await expect(bottom).toBeVisible();
		await userEvent.keyboard("{Enter}");
		await waitFor(() => expect(top).toHaveAccessibleName("Copied"));
		await expect(bottom).toHaveAccessibleName("Copied");
		await expect(write).toHaveBeenCalledWith(MANY_LINES);
	},
};

export const LongText: Story = {
	args: {
		fence: { language: "text", file: null },
		text: Array.from(
			{ length: 60 },
			(_, i) => `  Batch ${i + 1} of 60    128 records imported`,
		).join("\n"),
	},
	play: async ({ args, canvasElement }) => {
		const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		const buttons = () => canvas.getAllByRole("button", { name: "Copy text" });
		await waitFor(() => expect(buttons()).toHaveLength(2));
		await userEvent.click(buttons()[1]);
		await expect(write).toHaveBeenCalledWith(args.text);
	},
};
