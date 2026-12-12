import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Route } from "./page";

const KeyboardShortcutsPage = Route.options.component;
if (!KeyboardShortcutsPage) throw new Error("Expected the keyboard page");

const meta = {
	component: KeyboardShortcutsPage,
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof KeyboardShortcutsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", { name: "Navigation" }),
		).toBeVisible();
	},
};

export const Recording: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const [firstShortcut] = canvas
			.getAllByRole("button")
			.filter((button) => button.querySelector("kbd"));
		if (!firstShortcut) throw new Error("Expected a shortcut button");
		await userEvent.click(firstShortcut);
		await expect(firstShortcut).toHaveTextContent("Press a key…");
	},
};

export const NoMatch: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByPlaceholderText("Search"), "zzqx");
		await waitFor(() =>
			expect(
				canvas.getByText('No shortcuts found matching "zzqx"'),
			).toBeVisible(),
		);
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 316 },
	play: async ({ canvasElement }) => {
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		expectNoSqueezedText(pane);
	},
};
