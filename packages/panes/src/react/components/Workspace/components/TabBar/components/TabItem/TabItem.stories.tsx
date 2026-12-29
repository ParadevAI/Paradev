import type { Meta, StoryObj } from "@storybook/react-vite";
import { GlobeIcon } from "lucide-react";
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import {
	devTab,
	PANES,
	type StoryPaneData,
	storyRegistry,
	tab,
	withPaneContexts,
} from "../../../../fixtures";
import { TabItem } from "./TabItem";

const StoryTabItem = TabItem<StoryPaneData>;

const storeTab = tab("tab-store", [PANES.store]);
const longTitleTab = tab("tab-review", [PANES.store], {
	titleOverride: "Review: keep hidden tabs mounted after a switch",
});

const meta = {
	title: "Panes/TabItem",
	component: StoryTabItem,
	decorators: [
		(Story, { parameters }) =>
			parameters.paneAppearance === "cards" ? (
				<div className="flex h-12 w-40 items-center px-0.5">
					<Story />
				</div>
			) : (
				<div className="h-12 w-40 bg-muted/35 pt-1 shadow-[inset_0_-1px_0_var(--border)]">
					<Story />
				</div>
			),
		withPaneContexts,
	],
	args: {
		tab: storeTab,
		tabs: [devTab, storeTab],
		registry: storyRegistry,
		index: 1,
		isActive: true,
		onSelect: fn(),
		onClose: fn(),
		onCloseOthers: fn(),
		onCloseAll: fn(),
		onRename: fn(),
		onClick: fn(),
	},
} satisfies Meta<typeof StoryTabItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByText(PANES.store.data.title));
		await expect(args.onSelect).toHaveBeenCalledTimes(1);
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};

export const Inactive: Story = {
	args: { isActive: false },
	play: async ({ args, canvasElement }) => {
		const title = await within(canvasElement).findByText(
			PANES.store.data.title,
		);
		fireEvent.mouseDown(title, { button: 0 });
		await expect(args.onSelect).not.toHaveBeenCalled();
		fireEvent.dragStart(title, { dataTransfer: new DataTransfer() });
		fireEvent.dragEnd(title);
		await expect(args.onSelect).not.toHaveBeenCalled();
		await expect(args.onClick).not.toHaveBeenCalled();
	},
};

export const ActiveInUnfocusedArea: Story = {
	parameters: { paneAreaFocused: false },
};

export const LongTitle: Story = {
	args: { tab: longTitleTab, tabs: [longTitleTab], index: 0 },
};

export const IconAndAccessory: Story = {
	args: {
		renderIcon: () => <GlobeIcon className="size-3.5" />,
		renderAccessory: () => (
			<span
				title="Unsaved changes"
				className="block size-2 rounded-full bg-amber-500"
			/>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByTitle("Unsaved changes"),
		).toBeVisible();
	},
};

export const Preview: Story = {
	args: { isPreview: true },
};

export const Renaming: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.dblClick(await canvas.findByText(PANES.store.data.title));
		const input = await canvas.findByRole("textbox");
		await expect(input).toHaveValue(PANES.store.data.title);
		await expect(input).toHaveFocus();
		fireEvent.keyDown(input, { key: "Enter", isComposing: true });
		await expect(input).toHaveFocus();
		fireEvent.keyDown(input, { key: "Escape", isComposing: true });
		await expect(input).toHaveFocus();
		fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
		await expect(input).toHaveFocus();
	},
};

export const ContextMenu: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const title = await canvas.findByText(PANES.store.data.title);
		const rect = title.getBoundingClientRect();
		const point = {
			clientX: Math.round(rect.right),
			clientY: Math.round(rect.bottom),
		};
		fireEvent.contextMenu(title, point);
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => {
			expect(menu).toBeVisible();
			const menuRect = menu.getBoundingClientRect();
			expect(Math.abs(menuRect.left - point.clientX)).toBeLessThan(16);
			expect(Math.abs(menuRect.top - point.clientY)).toBeLessThan(16);
		});
		await expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual(["Rename", "Close", "Close Others", "Close All"]);
	},
};

export const CloseButton: Story = {
	play: async ({ args, canvasElement }) => {
		const closeButton = await within(canvasElement).findByRole("button", {
			name: `Close ${PANES.store.data.title}`,
		});
		closeButton.focus();
		await waitFor(() => expect(closeButton).toBeVisible());
		await userEvent.click(closeButton);
		await expect(args.onClose).toHaveBeenCalledTimes(1);
		await expect(args.onSelect).not.toHaveBeenCalled();
	},
};

export const Cards: Story = {
	parameters: { paneAppearance: "cards" },
};
