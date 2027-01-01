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
import { MERMAID_BROKEN, MERMAID_FLOW } from "../../fixtures";
import { MermaidBlock } from "./MermaidBlock";

const WIDE_FLOW = `flowchart LR
  Push[git push] --> Lint[biome check] --> Types[tsc --noEmit] --> Unit[bun test] --> Stories[test:stories] --> Build[turbo build] --> Sign[codesign] --> Notarize[notarize] --> Release[stable release]`;

const meta = {
	component: MermaidBlock,
	decorators: [withAppTheme, paneOf(640), withPierreWorkerPool],
	beforeEach: () => {
		useMarkdownPreferencesStore.setState({ wrapCodeBlocks: false });
	},
	args: { fence: { language: "mermaid", file: null }, text: MERMAID_FLOW },
} satisfies Meta<typeof MermaidBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

const drawn = (canvasElement: HTMLElement) =>
	within(canvasElement).findByRole(
		"button",
		{ name: "Show code" },
		{ timeout: 4000 },
	);

export const Diagram: Story = {
	play: async ({ canvasElement }) => {
		await drawn(canvasElement);
	},
};

export const CodeView: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(await drawn(canvasElement));
		const wrap = within(canvasElement).getByRole("button", {
			name: "Wrap lines",
		});
		wrap.focus();
		await expect(wrap).toBeVisible();
		await expect(
			within(canvasElement).getByRole("button", { name: "Copy code" }),
		).toBeVisible();
		await userEvent.click(wrap);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Diagram" }),
		);
		await userEvent.click(await drawn(canvasElement));
		await expect(
			within(canvasElement).getByRole("button", { name: "Wrap lines" }),
		).toHaveAttribute("aria-pressed", "true");
	},
};

export const CannotDraw: Story = {
	args: { text: MERMAID_BROKEN },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(
				/Diagram could not be drawn/,
				undefined,
				{
					timeout: 4000,
				},
			),
		).toBeVisible();
	},
};

export const Expanded: Story = {
	play: async ({ canvasElement }) => {
		await drawn(canvasElement);
		await userEvent.click(
			within(canvasElement).getAllByRole("button", {
				name: "Expand diagram",
			})[0] as HTMLElement,
		);
		const dialog = await within(document.body).findByRole("dialog", {
			name: "Diagram",
		});
		await waitFor(() => expect(dialog).toBeVisible());
	},
};

export const WideDiagramNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { text: WIDE_FLOW },
	play: async ({ canvasElement }) => {
		await drawn(canvasElement);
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
	args: { text: WIDE_FLOW },
};
