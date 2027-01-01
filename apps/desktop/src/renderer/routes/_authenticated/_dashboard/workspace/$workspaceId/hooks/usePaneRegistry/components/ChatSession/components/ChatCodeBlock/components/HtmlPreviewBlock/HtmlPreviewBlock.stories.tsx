import type { Meta, StoryObj } from "@storybook/react-vite";
import { withPierreWorkerPool } from "renderer/lib/storybook/withPierreWorkerPool";
import { useMarkdownPreferencesStore } from "renderer/stores/markdown-preferences";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
	withAppTheme,
} from "../../../../utils/chatStoryKit";
import { HTML_PAGE, LONG_PATH } from "../../fixtures";
import { HtmlPreviewBlock } from "./HtmlPreviewBlock";

const WIDE_PAGE = `<table style="width:1400px;border-collapse:collapse">
<tr><th>Suite</th><th>Cold start</th><th>Warm start</th><th>P95</th><th>Result</th></tr>
<tr><td>packages/chat-ui</td><td>812 ms</td><td>104 ms</td><td>9.8 ms</td><td>pass</td></tr>
</table>`;

const longFile = {
	path: LONG_PATH.replace(".ts", ".html"),
	fileName: "exponentialBackoffWithJitterAndCeiling.html",
	href: `${LONG_PATH.replace(".ts", ".html")}:1`,
};

const meta = {
	component: HtmlPreviewBlock,
	decorators: [withAppTheme, paneOf(640), withPierreWorkerPool],
	beforeEach: () => {
		useMarkdownPreferencesStore.setState({ wrapCodeBlocks: false });
	},
	args: { fence: { language: "html", file: null }, text: HTML_PAGE },
} satisfies Meta<typeof HtmlPreviewBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Preview: Story = {};

export const NamedFile: Story = {
	args: { fence: { language: "html", file: longFile } },
};

export const CodeView: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Code" }));
		const wrap = canvas.getByRole("button", { name: "Wrap lines" });
		wrap.focus();
		await expect(wrap).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Copy code" }),
		).toBeVisible();
		await expect(canvas.queryByRole("button", { name: /^Zoom/ })).toBeNull();
		await userEvent.click(wrap);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Preview" }),
		);
		await expect(canvas.getByRole("button", { name: "Preview" })).toHaveFocus();
		await userEvent.click(canvas.getByRole("button", { name: "Code" }));
		await expect(
			within(canvasElement).getByRole("button", { name: "Wrap lines" }),
		).toHaveAttribute("aria-pressed", "true");
	},
};

export const FullScreen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open full screen" }),
		);
		const dialog = await within(document.body).findByRole("dialog", {
			name: "HTML preview",
		});
		await waitFor(() => expect(dialog).toBeVisible());
	},
};

export const WidePageNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { fence: { language: "html", file: longFile }, text: WIDE_PAGE },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByRole("button"));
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
	args: { text: WIDE_PAGE },
};
