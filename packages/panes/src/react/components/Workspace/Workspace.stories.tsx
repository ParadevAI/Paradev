import type { Meta, StoryObj } from "@storybook/react-vite";
import { Alerter, alert } from "@superset/ui/atoms/Alert";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { StoreApi } from "zustand/vanilla";
import type { WorkspaceStore } from "../../../core/store";
import {
	emptyState,
	keepAliveRegistry,
	longTitleState,
	nestedSplitState,
	PANES,
	type StoryPaneData,
	StoryWorkspace,
	severalTabsState,
	sideBySideState,
	singlePaneState,
	storyPaneActions,
} from "./fixtures";

const DEV_LINE = "$ bun dev";
const STORE_LINE = "export function createWorkspaceStore<TData>(";
const TESTS_LINE = "$ bun test packages/panes";
const PREVIEW_LINE = "Dashboard preview";

function left(element: HTMLElement): number {
	return element.getBoundingClientRect().left;
}

function top(element: HTMLElement): number {
	return element.getBoundingClientRect().top;
}

function headerButtons(
	canvasElement: HTMLElement,
	paneTitle: string,
): [HTMLElement, HTMLElement] {
	const header = within(canvasElement)
		.getByTitle(paneTitle)
		.closest<HTMLElement>(".cursor-grab");
	if (!header) throw new Error(`No pane header for ${paneTitle}`);
	const [splitButton, closeButton] = within(header).getAllByRole("button");
	if (!splitButton || !closeButton) {
		throw new Error(`The header of ${paneTitle} has no actions`);
	}
	return [splitButton, closeButton];
}

const meta = {
	title: "Panes/Workspace",
	component: StoryWorkspace,
	decorators: [
		(Story) => (
			<div className="h-[560px] w-full overflow-hidden rounded-md border border-border">
				<Story />
			</div>
		),
	],
	args: {
		initialState: singlePaneState,
		paneActions: storyPaneActions(),
		onAddTab: fn(),
		onTabRenamed: fn(),
	},
} satisfies Meta<typeof StoryWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SinglePane: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(DEV_LINE),
		).toBeVisible();
	},
};

export const SplitSideBySide: Story = {
	args: { initialState: sideBySideState },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const first = await canvas.findByText(DEV_LINE);
		const second = canvas.getByText(STORE_LINE);
		await expect(left(second)).toBeGreaterThan(left(first) + 260);
		await expect(top(second)).toBe(top(first));
	},
};

export const NestedSplit: Story = {
	args: { initialState: nestedSplitState },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = await canvas.findByText(STORE_LINE);
		const upper = canvas.getByText(DEV_LINE);
		const lower = canvas.getByText(TESTS_LINE);
		await expect(left(upper)).toBeGreaterThan(left(editor) + 260);
		await expect(left(lower)).toBe(left(upper));
		await expect(top(lower)).toBeGreaterThan(top(upper) + 160);
	},
};

const renderTabAccessory = fn(() => null);

export const SeveralTabs: Story = {
	args: {
		initialState: severalTabsState,
		onTabClick: fn(),
		renderTabAccessory,
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText(STORE_LINE)).toBeVisible();
		const unchangedTab = expect.objectContaining({ id: "tab-dev" });
		await expect(renderTabAccessory).toHaveBeenCalledWith(unchangedTab);
		renderTabAccessory.mockClear();
		await userEvent.click(canvas.getByText(PANES.preview.data.title));
		await expect(await canvas.findByText(PREVIEW_LINE)).toBeVisible();
		await expect(canvas.queryByText(STORE_LINE)).not.toBeInTheDocument();
		await expect(args.onTabClick).toHaveBeenCalledTimes(1);
		await expect(renderTabAccessory).not.toHaveBeenCalledWith(unchangedTab);
	},
};

export const KeepsHiddenTabsMounted: Story = {
	args: {
		initialState: severalTabsState,
		registry: keepAliveRegistry,
		keepAliveTabs: 2,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(STORE_LINE);
		await userEvent.click(canvas.getByText(PANES.preview.data.title));
		await canvas.findByText(PREVIEW_LINE);
		await expect(
			canvas.getByText(STORE_LINE).closest("[inert]"),
		).toHaveAttribute("aria-hidden", "true");
	},
};

export const Empty: Story = {
	args: { initialState: emptyState },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("No tabs open"),
		).toBeVisible();
	},
};

export const EmptyWithCustomState: Story = {
	args: {
		initialState: emptyState,
		renderEmptyState: () => (
			<div className="flex flex-col items-center gap-1">
				<span className="text-foreground">Nothing is open</span>
				<span className="text-xs">Open a terminal, a file or a browser.</span>
			</div>
		),
	},
};

export const LongPaneTitle: Story = {
	args: { initialState: longTitleState },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const header = await canvas.findByTitle(PANES.longTitle.data.title);
		await expect(header.scrollWidth).toBeGreaterThan(header.clientWidth);
	},
};

export const Unfocused: Story = {
	args: { initialState: nestedSplitState, isFocused: false },
};

export const Cards: Story = {
	args: { initialState: nestedSplitState, appearance: "cards" },
	decorators: [
		(Story) => (
			<div className="h-full bg-muted/40">
				<Story />
			</div>
		),
	],
};

export const CardsFlush: Story = {
	args: { initialState: nestedSplitState, appearance: "cards", flush: true },
};

export const PaneAside: Story = {
	args: {
		initialState: sideBySideState,
		renderBelowTabBar: () => (
			<div className="flex h-8 shrink-0 items-center border-b border-border px-3 text-xs text-muted-foreground">
				Presets: dev server, tests, lint
			</div>
		),
		renderPaneAside: () => (
			<aside className="absolute inset-y-0 right-0 w-40 border-l border-border bg-muted/40 p-3 text-xs text-muted-foreground">
				Activity
			</aside>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const aside = await canvas.findByText("Activity");
		await expect(left(aside)).toBeGreaterThan(
			left(canvas.getByText(STORE_LINE)),
		);
	},
};

export const SplitsAndClosesFromHeader: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(DEV_LINE);
		const [splitButton] = headerButtons(canvasElement, PANES.dev.data.title);
		await userEvent.click(splitButton);
		await expect(await canvas.findByText("$ git status")).toBeVisible();
		const [, closeButton] = headerButtons(canvasElement, "zsh");
		await userEvent.click(closeButton);
		await waitFor(() =>
			expect(canvas.queryByText("$ git status")).not.toBeInTheDocument(),
		);
		await expect(canvas.getByText(DEV_LINE)).toBeVisible();
	},
};

/** Closing a pane from the keyboard leaves focus on the pane that is still open. */
export const ClosedPaneReturnsFocus: Story = {
	args: { initialState: sideBySideState },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(STORE_LINE);
		const [, closeButton] = headerButtons(
			canvasElement,
			PANES.store.data.title,
		);
		closeButton.focus();
		await userEvent.keyboard("{Enter}");
		await waitFor(() =>
			expect(canvas.queryByText(STORE_LINE)).not.toBeInTheDocument(),
		);
		const remaining = canvas
			.getByText(DEV_LINE)
			.closest<HTMLElement>("[tabindex='-1']");
		await waitFor(() =>
			expect(remaining?.contains(document.activeElement)).toBe(true),
		);
	},
};

/** Closing the active tab from the keyboard moves focus into the tab that is active next. */
export const ClosedTabReturnsFocus: Story = {
	args: { initialState: severalTabsState },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(STORE_LINE);
		canvas
			.getByRole("button", { name: `Close ${PANES.store.data.title}` })
			.focus();
		await userEvent.keyboard("{Enter}");
		await waitFor(() =>
			expect(canvas.queryByText(STORE_LINE)).not.toBeInTheDocument(),
		);
		await waitFor(() => {
			const focused = document.activeElement;
			expect(focused?.closest("[tabindex='-1']")).toBeInTheDocument();
			expect(canvasElement.contains(focused)).toBe(true);
		});
	},
};

/** The desktop close hotkeys call the store directly; focus still lands on the pane that stays open. */
export const HotkeyClosedPaneReturnsFocus: Story = {
	args: { initialState: sideBySideState, closeHotkeys: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const closing = (await canvas.findByText(STORE_LINE)).closest<HTMLElement>(
			"[data-pane-kind='file']",
		);
		if (closing) await userEvent.click(closing);
		await waitFor(() =>
			expect(closing?.contains(document.activeElement)).toBe(true),
		);
		await userEvent.keyboard("{Meta>}w{/Meta}");
		await waitFor(() =>
			expect(canvas.queryByText(STORE_LINE)).not.toBeInTheDocument(),
		);
		const remaining = canvas
			.getByText(DEV_LINE)
			.closest<HTMLElement>("[data-pane-kind='terminal']");
		await waitFor(() =>
			expect(remaining?.contains(document.activeElement)).toBe(true),
		);
	},
};

let hotkeyStore: StoreApi<WorkspaceStore<StoryPaneData>> | null = null;

/** Focus that moves elsewhere right after a close stays there; the pane that is active next does not take it back. */
export const FocusMovedAfterCloseStays: Story = {
	args: {
		initialState: sideBySideState,
		closeHotkeys: true,
		onStore: (store) => {
			hotkeyStore = store;
		},
	},
	decorators: [
		(Story) => (
			<>
				<input aria-label="Filter" />
				<Story />
			</>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const filter = within(document.body).getByRole("textbox", {
			name: "Filter",
		});
		const closing = (await canvas.findByText(STORE_LINE)).closest<HTMLElement>(
			"[tabindex='-1']",
		);
		if (closing) await userEvent.click(closing);
		await waitFor(() =>
			expect(closing?.contains(document.activeElement)).toBe(true),
		);
		let requested = false;
		const stop = hotkeyStore?.subscribe((state, previous) => {
			if (!state.focusRequest || state.focusRequest === previous.focusRequest)
				return;
			requested = true;
			filter.focus();
		});
		await userEvent.keyboard("{Meta>}w{/Meta}");
		await waitFor(() => expect(requested).toBe(true));
		stop?.();
		await new Promise((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(resolve)),
		);
		await expect(filter).toHaveFocus();
	},
};

/** Closing the active tab with the hotkey moves focus into the kept-alive tab that is active next. */
export const HotkeyClosedTabReturnsFocus: Story = {
	args: {
		initialState: severalTabsState,
		registry: keepAliveRegistry,
		keepAliveTabs: 2,
		closeHotkeys: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(STORE_LINE);
		await userEvent.click(canvas.getByText(PANES.preview.data.title));
		await canvas.findByText(PREVIEW_LINE);
		const [storeTab] = canvas.getAllByText(PANES.store.data.title);
		if (storeTab) await userEvent.click(storeTab);
		const closing = canvas
			.getByText(STORE_LINE)
			.closest<HTMLElement>("[tabindex='-1']");
		await waitFor(() => expect(closing?.closest("[inert]")).toBeNull());
		if (closing) await userEvent.click(closing);
		await waitFor(() =>
			expect(closing?.contains(document.activeElement)).toBe(true),
		);
		await userEvent.keyboard("{Meta>}{Shift>}w{/Shift}{/Meta}");
		await waitFor(() =>
			expect(canvas.queryByText(STORE_LINE)).not.toBeInTheDocument(),
		);
		const next = canvas
			.getByText(PREVIEW_LINE)
			.closest<HTMLElement>("[tabindex='-1']");
		await waitFor(() =>
			expect(next?.contains(document.activeElement)).toBe(true),
		);
	},
};

function confirmClose(): Promise<boolean> {
	return new Promise((resolve) => {
		alert({
			title: "Close this tab?",
			description: "A process is still running.",
			onDismiss: () => resolve(false),
			actions: [
				{ label: "Cancel", variant: "outline", onClick: () => resolve(false) },
				{
					label: "Close tab",
					variant: "destructive",
					onClick: () => resolve(true),
				},
			],
		});
	});
}

/** Confirming a close in a dialog still lands focus on the tab that is active next, after the dialog leaves. */
export const ConfirmedCloseReturnsFocus: Story = {
	args: {
		initialState: severalTabsState,
		registry: keepAliveRegistry,
		keepAliveTabs: 2,
		onBeforeCloseTab: confirmClose,
	},
	decorators: [
		(Story) => (
			<>
				<Story />
				<Alerter />
			</>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const page = within(document.body);
		await canvas.findByText(STORE_LINE);
		await userEvent.click(canvas.getByText(PANES.preview.data.title));
		await canvas.findByText(PREVIEW_LINE);
		const [storeTab] = canvas.getAllByText(PANES.store.data.title);
		if (storeTab) await userEvent.click(storeTab);
		await waitFor(() =>
			expect(
				canvas.getByText(STORE_LINE).closest("[inert]"),
			).not.toBeInTheDocument(),
		);
		canvas
			.getByRole("button", { name: `Close ${PANES.store.data.title}` })
			.focus();
		await userEvent.keyboard("{Enter}");
		await userEvent.click(
			await page.findByRole("button", { name: "Close tab" }),
		);
		await waitFor(() =>
			expect(page.queryByRole("dialog")).not.toBeInTheDocument(),
		);
		const next = canvas
			.getByText(PREVIEW_LINE)
			.closest<HTMLElement>("[tabindex='-1']");
		await waitFor(() =>
			expect(next?.contains(document.activeElement)).toBe(true),
		);
	},
};
