import type { Meta, StoryObj } from "@storybook/react-vite";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { GitBranchIcon, PanelRightIcon } from "lucide-react";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { createWorkspaceStore } from "../../../../../core/store";
import {
	devTab,
	manyTabs,
	PANES,
	type StoryPaneData,
	severalTabs,
	storyRegistry,
	tab,
	withPaneContexts,
} from "../../fixtures";
import { TabBar } from "./TabBar";

const StoryTabBar = TabBar<StoryPaneData>;

const longTitleTabs = [
	tab("tab-migration", [PANES.dev], {
		titleOverride: "Migrate the billing tables to the new schema",
	}),
	tab("tab-review", [PANES.store], {
		titleOverride: "Review: keep hidden tabs mounted after a switch",
	}),
	tab("tab-preview", [PANES.preview]),
];

function addTabButton(canvasElement: HTMLElement): HTMLElement {
	return within(canvasElement).getByRole("button", { name: "New tab" });
}

const meta = {
	title: "Panes/TabBar",
	component: StoryTabBar,
	decorators: [
		(Story, { parameters }) => (
			<div
				data-tab-bar-frame
				className="overflow-hidden rounded-md border border-border"
				style={{
					width: parameters.tabBarWidth ?? "100%",
					zoom: parameters.tabBarZoom,
				}}
			>
				<Story />
			</div>
		),
		withPaneContexts,
	],
	args: {
		store: createWorkspaceStore<StoryPaneData>(),
		tabs: severalTabs,
		registry: storyRegistry,
		activeTabId: "tab-store",
		onSelectTab: fn(),
		onCloseTab: fn(),
		onCloseOtherTabs: fn(),
		onCloseAllTabs: fn(),
		onRenameTab: fn(),
		onReorderTab: fn(),
		onMovePaneToNewTab: fn(),
		onAddTab: fn(),
	},
} satisfies Meta<typeof StoryTabBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SeveralTabs: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByText(PANES.tests.data.title));
		await expect(args.onSelectTab).toHaveBeenCalledWith("tab-tests");
		await userEvent.click(addTabButton(canvasElement));
		await expect(args.onAddTab).toHaveBeenCalledTimes(1);
	},
};

export const OneTab: Story = {
	args: { tabs: [devTab], activeTabId: "tab-dev" },
};

export const NoTabs: Story = {
	args: { tabs: [], activeTabId: null },
	play: async ({ canvasElement }) => {
		await expect(addTabButton(canvasElement)).toBeVisible();
	},
};

export const Overflowing: Story = {
	args: { tabs: manyTabs, activeTabId: "tab-README.md" },
	parameters: { tabBarWidth: 560 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const activeTab = await canvas.findByText("README.md");
		const scroller = activeTab.closest<HTMLElement>(".overflow-x-auto");
		if (!scroller) throw new Error("The tab track has no scroller");
		await waitFor(() => {
			expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
			expect(activeTab.getBoundingClientRect().right).toBeLessThanOrEqual(
				scroller.getBoundingClientRect().right,
			);
		});
		await expect(scroller).not.toContainElement(addTabButton(canvasElement));
	},
};

export const WideTabs: Story = {
	args: { tabs: longTitleTabs, activeTabId: "tab-review", wideTabs: true },
	parameters: { tabBarWidth: 480, paneAppearance: "cards" },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const title = await canvas.findByText(
			"Review: keep hidden tabs mounted after a switch",
		);
		const scroller = title.closest<HTMLElement>(".overflow-x-auto");
		if (!scroller) throw new Error("The tab track has no scroller");
		await waitFor(() => {
			expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
			expect(scroller).not.toContainElement(addTabButton(canvasElement));
		});
		await userEvent.click(addTabButton(canvasElement));
		await expect(args.onAddTab).toHaveBeenCalledTimes(1);
		canvas.getByRole("button", { name: `Close ${title.textContent}` }).focus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onCloseTab).toHaveBeenCalledWith("tab-review");
	},
};

export const ChangeWidthWhileOverflowing: Story = {
	args: { tabs: manyTabs, activeTabId: "tab-Pane.tsx" },
	parameters: { tabBarWidth: 360 },
	render: function ChangeWidth(args) {
		const [wideTabs, setWideTabs] = useState(false);
		return (
			<>
				<StoryTabBar {...args} wideTabs={wideTabs} />
				<button type="button" onClick={() => setWideTabs(!wideTabs)}>
					Toggle wide tabs
				</button>
			</>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const title = await canvas.findByText("Pane.tsx");
		const slot = title.closest<HTMLElement>("[data-tab-slot]");
		const scroller = title.closest<HTMLElement>(".overflow-x-auto");
		if (!slot || !scroller) throw new Error("Expected a scrollable tab");
		const expectRevealed = () => {
			const tab = slot.getBoundingClientRect();
			const view = scroller.getBoundingClientRect();
			expect(tab.left).toBeGreaterThanOrEqual(view.left);
			expect(tab.right).toBeLessThanOrEqual(view.right);
		};
		await waitFor(expectRevealed);
		const initialWidth = slot.getBoundingClientRect().width;
		const toggle = canvas.getByRole("button", { name: "Toggle wide tabs" });
		await userEvent.click(toggle);
		await waitFor(() => {
			expect(slot.getBoundingClientRect().width).toBeGreaterThan(initialWidth);
			expectRevealed();
		});
		await userEvent.click(toggle);
		await waitFor(expectRevealed);
	},
};

export const LongTitles: Story = {
	args: { tabs: longTitleTabs, activeTabId: "tab-review" },
};

export const IconsAndAccessories: Story = {
	args: {
		renderTabIcon: (entry) =>
			entry.id === "tab-preview" ? (
				<span className="block size-3 rounded-sm bg-emerald-500" />
			) : null,
		renderTabAccessory: (entry) =>
			entry.id === "tab-tests" ? (
				<span
					title="Needs attention"
					className="block size-2 rounded-full bg-amber-500"
				/>
			) : null,
		isPreviewTab: (entry) => entry.id === "tab-dev",
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByTitle("Needs attention"),
		).toBeVisible();
	},
};

export const LeadingAndTrailing: Story = {
	args: {
		dragGutter: true,
		renderTabBarLeading: () => (
			<div className="flex items-center gap-1.5 px-3 text-xs text-muted-foreground">
				<GitBranchIcon className="size-3.5" />
				fix-tab-overflow
			</div>
		),
		renderTabBarTrailing: () => (
			<button
				type="button"
				aria-label="Toggle the right pane"
				className="rounded p-1.5 text-muted-foreground hover:bg-accent/60 hover:text-foreground"
			>
				<PanelRightIcon className="size-4" />
			</button>
		),
	},
};

export const NarrowDragGutter: Story = {
	parameters: { paneAppearance: "cards", tabBarWidth: 140 },
	args: {
		dragGutter: true,
		renderTabBarTrailing: () => (
			<button
				type="button"
				aria-label="Toggle the right pane"
				className="rounded p-1.5 text-muted-foreground hover:bg-accent/60 hover:text-foreground"
			>
				<PanelRightIcon className="size-4" />
			</button>
		),
	},
	play: async ({ canvasElement }) => {
		const trailing = within(canvasElement).getByRole("button", {
			name: "Toggle the right pane",
		});
		const frame = canvasElement.querySelector<HTMLElement>(
			"[data-tab-bar-frame]",
		);
		await expect(frame).not.toBeNull();
		await waitFor(() =>
			expect(trailing.getBoundingClientRect().right).toBeLessThanOrEqual(
				frame?.getBoundingClientRect().right ?? Number.NEGATIVE_INFINITY,
			),
		);
	},
};

const nextFrames = (count: number) =>
	new Promise<void>((resolve) => {
		const step = (left: number) =>
			left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1));
		step(count);
	});

function sweepWithoutFlips(from: number, to: number) {
	return async ({ canvasElement }: { canvasElement: HTMLElement }) => {
		const frame = canvasElement.querySelector<HTMLElement>(
			"[data-tab-bar-frame]",
		);
		if (!frame) throw new Error("The story has no tab bar frame");
		const addButtonPlace = () =>
			addTabButton(canvasElement).closest(".overflow-y-hidden")
				? "track"
				: "after";
		for (let width = from; width >= to; width -= 1) {
			frame.style.width = `${width}px`;
			await nextFrames(2);
			const place = addButtonPlace();
			for (let i = 0; i < 3; i++) {
				await nextFrames(1);
				await expect(addButtonPlace(), `at ${width}px`).toBe(place);
			}
		}
	};
}

const shareTrailing = () => (
	<button type="button" className="w-28 text-xs">
		Share
	</button>
);

export const AddButtonAtOverflowEdge: Story = {
	parameters: { paneAppearance: "cards", tabBarWidth: 260 },
	args: {
		tabs: longTitleTabs.slice(0, 1),
		activeTabId: "tab-migration",
		renderTabBarTrailing: shareTrailing,
	},
	play: sweepWithoutFlips(250, 210),
};

export const PaddedBarAtOverflowEdge: Story = {
	parameters: { paneAppearance: "cards", tabBarWidth: 280 },
	args: {
		className: "px-2",
		tabs: longTitleTabs.slice(0, 1),
		activeTabId: "tab-migration",
		renderTabBarTrailing: shareTrailing,
	},
	play: sweepWithoutFlips(270, 220),
};

export const ZoomedBarAtOverflowEdge: Story = {
	parameters: { paneAppearance: "cards", tabBarWidth: 260, tabBarZoom: 0.8 },
	args: {
		tabs: longTitleTabs.slice(0, 1),
		activeTabId: "tab-migration",
		renderTabBarTrailing: shareTrailing,
	},
	play: sweepWithoutFlips(250, 200),
};

export const EmptyBarWithDragGutter: Story = {
	parameters: { paneAppearance: "cards", tabBarWidth: 120 },
	args: { tabs: [], activeTabId: null, dragGutter: true },
	play: sweepWithoutFlips(110, 50),
};

export const AddButtonReturnsWhenRoomGrows: Story = {
	parameters: { paneAppearance: "cards", tabBarWidth: 220 },
	args: {
		tabs: longTitleTabs.slice(0, 1),
		activeTabId: "tab-migration",
		renderTabBarTrailing: shareTrailing,
	},
	play: async ({ canvasElement }) => {
		const frame = canvasElement.querySelector<HTMLElement>(
			"[data-tab-bar-frame]",
		);
		if (!frame) throw new Error("The story has no tab bar frame");
		const inTrack = () =>
			addTabButton(canvasElement).closest(".overflow-y-hidden") !== null;
		await waitFor(() => expect(inTrack()).toBe(false));
		frame.style.width = "240px";
		await waitFor(() => expect(inTrack()).toBe(true));
		const share = within(canvasElement).getByRole("button", { name: "Share" });
		await expect(share.getBoundingClientRect().right).toBeLessThanOrEqual(
			frame.getBoundingClientRect().right,
		);
	},
};

export const AddTabMenu: Story = {
	args: {
		onAddTab: undefined,
		renderAddTabMenu: ({ runAfterClose }) => (
			<>
				<DropdownMenuItem onSelect={() => runAfterClose(() => {})}>
					New terminal
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => runAfterClose(() => {})}>
					New chat
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => runAfterClose(() => {})}>
					New browser
				</DropdownMenuItem>
			</>
		),
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(addTabButton(canvasElement));
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() =>
			expect(within(menu).getByText("New terminal")).toBeVisible(),
		);
	},
};

export const Cards: Story = {
	parameters: { paneAppearance: "cards" },
};
