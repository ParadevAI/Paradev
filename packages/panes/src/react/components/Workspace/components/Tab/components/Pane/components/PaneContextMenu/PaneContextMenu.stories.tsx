import type { Meta, StoryObj } from "@storybook/react-vite";
import { Columns2Icon, Rows2Icon, XIcon } from "lucide-react";
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import {
	rendererContext,
	type StoryPaneData,
} from "../../../../../../fixtures";
import { PaneContextMenu } from "./PaneContextMenu";

const StoryPaneContextMenu = PaneContextMenu<StoryPaneData>;

const PANE_TEXT = "Right-click this pane";

const meta = {
	title: "Panes/PaneContextMenu",
	component: StoryPaneContextMenu,
	args: {
		context: rendererContext(),
		children: (
			<div className="flex h-[240px] w-[420px] items-center justify-center rounded-md border border-border bg-background text-xs text-muted-foreground">
				{PANE_TEXT}
			</div>
		),
		actions: [
			{
				key: "split-right",
				label: "Split right",
				icon: <Columns2Icon className="size-4" />,
				shortcut: "⌘D",
				onSelect: fn(),
			},
			{
				key: "split-down",
				label: "Split down",
				icon: <Rows2Icon className="size-4" />,
				shortcut: "⇧⌘D",
				onSelect: fn(),
			},
			{
				key: "open-link",
				label: "Open link",
				hidden: () => true,
			},
			{
				key: "move",
				label: "Move to tab",
				children: [
					{ key: "move-new", label: "New tab", onSelect: fn() },
					{ key: "move-separator", type: "separator" },
					{ key: "move-store", label: "store.ts", onSelect: fn() },
					{ key: "move-preview", label: "localhost:3000", onSelect: fn() },
				],
			},
			{
				key: "equalize",
				label: "Equalize splits",
				disabled: (context) => context.pane.parentDirection === null,
			},
			{ key: "separator", type: "separator" },
			{
				key: "close",
				label: "Close pane",
				icon: <XIcon className="size-4" />,
				shortcut: "⌘W",
				variant: "destructive",
				onSelect: fn(),
			},
		],
	},
} satisfies Meta<typeof StoryPaneContextMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

async function rightClickPane(canvasElement: HTMLElement) {
	const pane = await within(canvasElement).findByText(PANE_TEXT);
	fireEvent.contextMenu(pane);
}

async function openMenu(canvasElement: HTMLElement): Promise<HTMLElement> {
	await rightClickPane(canvasElement);
	const menu = await within(document.body).findByRole("menu");
	await waitFor(() => expect(menu).toBeVisible());
	return menu;
}

export const Open: Story = {
	play: async ({ canvasElement }) => {
		const menu = within(await openMenu(canvasElement));
		await expect(menu.queryByText("Open link")).not.toBeInTheDocument();
		await expect(
			menu.getByRole("menuitem", { name: "Equalize splits" }),
		).toHaveAttribute("aria-disabled", "true");
	},
};

export const Submenu: Story = {
	play: async ({ canvasElement }) => {
		const menu = within(await openMenu(canvasElement));
		await userEvent.click(menu.getByRole("menuitem", { name: "Move to tab" }));
		await waitFor(() =>
			expect(
				within(document.body).getByRole("menuitem", { name: "New tab" }),
			).toBeVisible(),
		);
	},
};

export const WithoutActions: Story = {
	args: { actions: [] },
	play: async ({ canvasElement }) => {
		await rightClickPane(canvasElement);
		await expect(
			within(document.body).queryByRole("menu"),
		).not.toBeInTheDocument();
	},
};
