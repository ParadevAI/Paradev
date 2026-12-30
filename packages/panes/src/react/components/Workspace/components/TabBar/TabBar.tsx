import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import {
	HEADER_ICON_BUTTON_CLASS,
	HEADER_ICON_STROKE_WIDTH,
} from "@superset/ui/lib/header-controls";
import { OverflowFadeContainer } from "@superset/ui/overflow-fade-container";
import { cn } from "@superset/ui/utils";
import { PlusIcon } from "lucide-react";
import {
	type ComponentProps,
	type ReactNode,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useDrop } from "react-dnd";
import type { StoreApi } from "zustand/vanilla";
import type { WorkspaceStore } from "../../../../../core/store";
import {
	transferPaneToNewTab,
	transferTabToIndex,
} from "../../../../../core/transfer";
import type { Tab } from "../../../../../types";
import { usePaneAppearance } from "../../../../hooks/usePaneAppearance";
import type { AddTabMenuActions, PaneRegistry } from "../../../../types";
import { PANE_DRAG_TYPE } from "../Tab/components/Pane/components/PaneHeader";
import { TAB_DRAG_TYPE, TabItem } from "./components/TabItem";
import {
	ADD_TAB_SLOT_WIDTH,
	computeInsertIndex,
	DRAG_GUTTER_WIDTH,
	scrollLeftToRevealTab,
	TAB_BAR_FADE_WIDTH,
	TAB_MAX_WIDTH,
	TAB_MIN_WIDTH,
	tabsFitWithAddSlot,
} from "./utils";

function drawnTabWidth(track: HTMLElement): number {
	return (
		track.querySelector("[data-tab-slot]")?.getBoundingClientRect().width ??
		TAB_MAX_WIDTH
	);
}

function layoutTabWidth(track: HTMLElement): number {
	const slot = track.querySelector<HTMLElement>("[data-tab-slot]");
	return slot ? Number.parseFloat(getComputedStyle(slot).width) : TAB_MAX_WIDTH;
}

interface TabBarProps<TData> {
	/** Classes for the bar row, merged over its defaults. */
	className?: string;
	/** Keeps a window-drag gap after the tabs, for a bar in a window title bar. */
	dragGutter?: boolean;
	store: StoreApi<WorkspaceStore<TData>>;
	tabs: Tab<TData>[];
	registry: PaneRegistry<TData>;
	activeTabId: string | null;
	onSelectTab: (tabId: string) => void;
	onCloseTab: (tabId: string) => void;
	onCloseOtherTabs: (tabId: string) => void;
	onCloseAllTabs: () => void;
	onRenameTab?: (tabId: string, title: string | undefined) => void;
	onTabClick?: (tab: Tab<TData>) => void;
	isPreviewTab?: (tab: Tab<TData>) => boolean;
	onReorderTab: (tabId: string, toIndex: number) => void;
	onMovePaneToNewTab: (paneId: string, toIndex: number) => void;
	renderTabIcon?: (tab: Tab<TData>) => ReactNode;
	renderAddTabMenu?: (actions: AddTabMenuActions) => ReactNode;
	onAddTab?: () => void;
	renderTabBarLeading?: () => ReactNode;
	renderTabBarTrailing?: () => ReactNode;
	renderTabAccessory?: (tab: Tab<TData>) => ReactNode;
}

type TabDragItem = { tabId: string; store?: unknown };
type PaneDragItem = { paneId: string; store?: unknown };

function AddTabButton<_TData>({
	renderAddTabMenu,
	onAddTab,
}: {
	renderAddTabMenu?: (actions: AddTabMenuActions) => ReactNode;
	onAddTab?: () => void;
}) {
	const { t } = useLingui();
	const pendingActionRef = useRef<(() => void) | null>(null);
	const isCards = usePaneAppearance() === "cards";
	const label = t({ message: "New tab" });
	const button = isCards ? (
		<button
			aria-label={label}
			className={HEADER_ICON_BUTTON_CLASS}
			type="button"
			onClick={onAddTab}
		>
			<PlusIcon className="size-4" strokeWidth={HEADER_ICON_STROKE_WIDTH} />
		</button>
	) : (
		<Button
			aria-label={label}
			className="ml-1.5 size-7 rounded-md border border-border/60 bg-muted/30 px-1 text-muted-foreground shadow-none hover:bg-accent/60 hover:text-foreground"
			size="icon"
			type="button"
			variant="ghost"
			onClick={onAddTab}
		>
			<PlusIcon className="size-3.5" />
		</Button>
	);

	if (renderAddTabMenu) {
		return (
			<DropdownMenu>
				<DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					className="w-56"
					onCloseAutoFocus={(event) => {
						const action = pendingActionRef.current;
						if (!action) return;
						pendingActionRef.current = null;
						event.preventDefault();
						action();
					}}
				>
					{renderAddTabMenu({
						runAfterClose: (action) => {
							pendingActionRef.current = action;
						},
					})}
				</DropdownMenuContent>
			</DropdownMenu>
		);
	}

	return button;
}

export function TabBar<TData>({
	className,
	dragGutter = false,
	store,
	tabs,
	registry,
	activeTabId,
	onSelectTab,
	onCloseTab,
	onCloseOtherTabs,
	onCloseAllTabs,
	onRenameTab,
	onTabClick,
	isPreviewTab,
	onReorderTab,
	onMovePaneToNewTab,
	renderTabIcon,
	renderAddTabMenu,
	onAddTab,
	renderTabBarLeading,
	renderTabBarTrailing,
	renderTabAccessory,
}: TabBarProps<TData>) {
	const isCards = usePaneAppearance() === "cards";
	const tabsTrackRef = useRef<HTMLDivElement>(null);
	const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);
	const activeTabIndex = tabs.findIndex((tab) => tab.id === activeTabId);
	const rootRef = useRef<HTMLDivElement | null>(null);
	const [tabWidthHold, setTabWidthHold] = useState<{
		width: number;
		tabCount: number;
	} | null>(null);
	const [previousTabCount, setPreviousTabCount] = useState(tabs.length);
	if (previousTabCount !== tabs.length) {
		setPreviousTabCount(tabs.length);
		if (tabs.length > previousTabCount) setTabWidthHold(null);
	}
	const heldTabWidth =
		tabWidthHold && tabs.length <= tabWidthHold.tabCount
			? tabWidthHold.width
			: null;
	useLayoutEffect(() => {
		const track = tabsTrackRef.current;
		const scroller = track?.parentElement;
		if (!track || !scroller || !hasHorizontalOverflow || activeTabIndex < 0)
			return;
		const reveal = (behavior: ScrollBehavior) => {
			const next = scrollLeftToRevealTab({
				index: activeTabIndex,
				tabWidth: heldTabWidth ?? layoutTabWidth(track),
				scrollLeft: scroller.scrollLeft,
				viewportWidth: scroller.clientWidth,
				endInset: TAB_BAR_FADE_WIDTH,
			});
			if (next !== null) scroller.scrollTo({ left: next, behavior });
		};
		let revealedWidth: number | null = null;
		const frame = requestAnimationFrame(() => {
			revealedWidth = scroller.clientWidth;
			reveal("smooth");
		});
		const observer = new ResizeObserver(() => {
			if (revealedWidth === null || scroller.clientWidth === revealedWidth)
				return;
			revealedWidth = scroller.clientWidth;
			reveal("instant");
		});
		observer.observe(scroller);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [activeTabIndex, hasHorizontalOverflow, heldTabWidth]);

	const dragInsideRef = useRef(false);
	const markDragInside = () => {
		dragInsideRef.current = true;
	};
	const insertIndexRef = useRef<number | null>(null);
	const [insertLineLeft, setInsertLineLeft] = useState<number | null>(null);
	const clearInsertLine = useCallback(() => {
		dragInsideRef.current = false;
		insertIndexRef.current = null;
		setInsertLineLeft(null);
	}, []);

	const closeTabHoldingWidths = (tabId: string) => {
		const track = tabsTrackRef.current;
		if (track && rootRef.current?.matches(":hover")) {
			setTabWidthHold({
				width: layoutTabWidth(track),
				tabCount: tabs.length - 1,
			});
		}
		onCloseTab(tabId);
	};

	const latestTabActions = {
		onSelectTab,
		closeTabHoldingWidths,
		onCloseOtherTabs,
		onCloseAllTabs,
		onRenameTab,
		onTabClick,
	};
	const tabActionsRef = useRef(latestTabActions);
	useLayoutEffect(() => {
		tabActionsRef.current = latestTabActions;
	});
	const [tabActions] = useState(() => ({
		select: (tabId: string) => tabActionsRef.current.onSelectTab(tabId),
		close: (tabId: string) =>
			tabActionsRef.current.closeTabHoldingWidths(tabId),
		closeOthers: (tabId: string) =>
			tabActionsRef.current.onCloseOtherTabs(tabId),
		closeAll: () => tabActionsRef.current.onCloseAllTabs(),
		rename: (tabId: string, title: string | undefined) =>
			tabActionsRef.current.onRenameTab?.(tabId, title),
		click: (tab: Tab<TData>) => tabActionsRef.current.onTabClick?.(tab),
	}));

	const [{ isOver }, connectDrop] = useDrop(
		() => ({
			accept: [TAB_DRAG_TYPE, PANE_DRAG_TYPE],
			hover: (_item: TabDragItem | PaneDragItem, monitor) => {
				// The HTML5 backend can deliver a queued hover after dragleave or blur.
				if (!dragInsideRef.current) return;
				const track = tabsTrackRef.current;
				const offset = monitor.getClientOffset();
				if (!track || !offset) return;

				const tabWidth = drawnTabWidth(track);
				const idx = computeInsertIndex(
					offset.x,
					track.getBoundingClientRect(),
					tabs.length,
					tabWidth,
				);
				insertIndexRef.current = idx;
				setInsertLineLeft(idx * layoutTabWidth(track));
			},
			drop: (item: TabDragItem | PaneDragItem, monitor) => {
				const idx = insertIndexRef.current;
				if (idx === null) return;

				clearInsertLine();

				const source = item.store as typeof store | undefined;
				if (source && source !== store) {
					if (monitor.getItemType() === PANE_DRAG_TYPE && "paneId" in item) {
						transferPaneToNewTab({
							source,
							target: store,
							paneId: item.paneId,
							toIndex: idx,
						});
					} else if ("tabId" in item) {
						transferTabToIndex({
							source,
							target: store,
							tabId: item.tabId,
							toIndex: idx,
						});
					}
					return;
				}

				if (monitor.getItemType() === PANE_DRAG_TYPE && "paneId" in item) {
					onMovePaneToNewTab(item.paneId, idx);
					return;
				}

				if (monitor.getItemType() !== TAB_DRAG_TYPE || !("tabId" in item)) {
					return;
				}

				const dragIndex = tabs.findIndex((t) => t.id === item.tabId);
				if (dragIndex === -1) return;

				// Adjust for removal of dragged tab
				let toIndex = idx;
				if (dragIndex < toIndex) toIndex--;

				onReorderTab(item.tabId, toIndex);
			},
			collect: (monitor) => ({
				isOver: monitor.isOver(),
			}),
		}),
		[store, tabs, onReorderTab, onMovePaneToNewTab, clearInsertLine],
	);

	useLayoutEffect(() => {
		if (!isOver) return;
		window.addEventListener("blur", clearInsertLine);
		return () => window.removeEventListener("blur", clearInsertLine);
	}, [isOver, clearInsertLine]);

	const setRootRef = useCallback(
		(node: HTMLDivElement | null) => {
			rootRef.current = node;
			connectDrop(node);
		},
		[connectDrop],
	);

	const handleOverflowChange = useCallback<
		NonNullable<
			ComponentProps<typeof OverflowFadeContainer>["onOverflowChange"]
		>
	>((state) => {
		if (state.hasOverflowX) setHasHorizontalOverflow(true);
	}, []);

	const tabCount = tabs.length;
	useLayoutEffect(() => {
		const scroller = tabsTrackRef.current?.parentElement;
		const bar = scroller?.parentElement;
		if (!scroller || !bar || !hasHorizontalOverflow) return;
		const check = () => {
			const style = getComputedStyle(scroller);
			const gutter = bar.querySelector<HTMLElement>(
				":scope > [data-drag-gutter]",
			);
			const trackWidth =
				scroller.clientWidth -
				Number.parseFloat(style.paddingLeft) -
				Number.parseFloat(style.paddingRight) +
				ADD_TAB_SLOT_WIDTH -
				Math.max(0, bar.scrollWidth - bar.clientWidth) -
				(gutter ? Math.max(0, DRAG_GUTTER_WIDTH - gutter.offsetWidth) : 0);
			if (
				tabsFitWithAddSlot({
					tabCount,
					tabWidth: heldTabWidth ?? TAB_MIN_WIDTH,
					trackWidth,
				})
			) {
				setHasHorizontalOverflow(false);
			}
		};
		check();
		const observer = new ResizeObserver(check);
		observer.observe(bar);
		observer.observe(scroller);
		return () => observer.disconnect();
	}, [hasHorizontalOverflow, tabCount, heldTabWidth]);

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: leaving the bar clears transient drag and hover state
		<div
			ref={setRootRef}
			onMouseLeave={() => setTabWidthHold(null)}
			onDragEnter={markDragInside}
			onDragOver={markDragInside}
			onDragLeave={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
					clearInsertLine();
				}
			}}
			// Not `drag` with `no-drag` children: the carve-outs are lost inside
			// the masked, scrollable OverflowFadeContainer, and the whole bar
			// then swallows clicks.
			className={cn(
				isCards
					? "group/root-tabs flex h-12 min-w-0 shrink-0 items-stretch shadow-[inset_0_-1px_0_var(--border)]"
					: "group/root-tabs flex h-12 min-w-0 shrink-0 items-stretch bg-muted/45 shadow-[inset_0_-1px_0_var(--border)] dark:bg-muted/35",
				className,
			)}
		>
			{renderTabBarLeading && (
				<div
					className={cn(
						"flex h-full shrink-0 items-stretch",
						!isCards && "border-b border-border",
					)}
				>
					{renderTabBarLeading()}
				</div>
			)}
			<OverflowFadeContainer
				observeChildren
				onOverflowChange={handleOverflowChange}
				style={
					isCards && !dragGutter
						? { minWidth: TAB_MIN_WIDTH + TAB_BAR_FADE_WIDTH }
						: undefined
				}
				className={cn(
					"hide-scrollbar flex w-0 min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden",
					isCards && "pl-1.5",
				)}
			>
				<div
					ref={tabsTrackRef}
					// Not `no-drag`: the window-drag map ignores scroll clipping, so the
					// scrolled-away part of a `no-drag` track cancels drag regions
					// that come before the bar.
					className="relative flex h-full flex-1 items-stretch [-webkit-app-region:initial]"
				>
					{tabs.map((tab, i) => (
						<div
							className={
								isCards ? "flex h-full items-center px-0.5" : "h-full pt-1"
							}
							data-tab-slot
							key={tab.id}
							style={
								heldTabWidth === null
									? {
											flex: `0 1 ${TAB_MAX_WIDTH}px`,
											minWidth: TAB_MIN_WIDTH,
											contain: "inline-size",
										}
									: {
											flex: `0 0 ${heldTabWidth}px`,
											minWidth: 0,
											contain: "inline-size",
										}
							}
						>
							<TabItem
								tab={tab}
								tabs={tabs}
								store={store}
								registry={registry}
								index={i}
								isActive={tab.id === activeTabId}
								onSelect={tabActions.select}
								onClose={tabActions.close}
								onCloseOthers={tabActions.closeOthers}
								onCloseAll={tabActions.closeAll}
								onRename={onRenameTab ? tabActions.rename : undefined}
								onClick={onTabClick ? tabActions.click : undefined}
								isPreview={isPreviewTab?.(tab) ?? false}
								renderIcon={renderTabIcon}
								renderAccessory={renderTabAccessory}
							/>
						</div>
					))}
					{isOver && insertLineLeft !== null && (
						<div
							className="pointer-events-none absolute top-0 z-10 h-full w-0.5 bg-primary opacity-85"
							data-tab-insert-line
							style={{ left: insertLineLeft }}
						/>
					)}
					{!hasHorizontalOverflow && (
						<div
							style={{ width: ADD_TAB_SLOT_WIDTH }}
							className={cn(
								"flex h-full shrink-0 items-center justify-center",
								!isCards && "pt-1",
							)}
						>
							<AddTabButton
								renderAddTabMenu={renderAddTabMenu}
								onAddTab={onAddTab}
							/>
						</div>
					)}
					{/* Empty space to the right of the tabs; collapses to 0 when the tabs fill the bar. */}
					<div
						className={cn(
							"drag h-full flex-1",
							!isCards && "border-b border-border",
						)}
					/>
				</div>
			</OverflowFadeContainer>
			{hasHorizontalOverflow && (
				<div
					style={{ width: ADD_TAB_SLOT_WIDTH }}
					className={cn(
						"no-drag flex h-full shrink-0 items-center justify-center",
						!isCards && "pt-1",
					)}
				>
					<AddTabButton
						renderAddTabMenu={renderAddTabMenu}
						onAddTab={onAddTab}
					/>
				</div>
			)}
			{dragGutter && (
				<div
					data-drag-gutter
					style={{ width: DRAG_GUTTER_WIDTH }}
					className={cn(
						"drag h-full min-w-2 shrink",
						!isCards && "border-b border-border",
					)}
				/>
			)}
			{renderTabBarTrailing && (
				<div
					className={cn(
						"no-drag flex h-full shrink-0 items-center px-1",
						!isCards && "border-b border-border",
					)}
				>
					{renderTabBarTrailing()}
				</div>
			)}
		</div>
	);
}
