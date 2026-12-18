import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuTrigger,
} from "@superset/ui/context-menu";
import { useRunAfterMenuClose } from "@superset/ui/hooks/use-run-after-menu-close";
import {
	HEADER_TAB_CLOSE_CLASS,
	headerTabClassName,
} from "@superset/ui/lib/header-controls";
import { OverflowFadeText } from "@superset/ui/overflow-fade-text";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { PencilIcon, XIcon } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useDrag, useDrop } from "react-dnd";
import type { Tab } from "../../../../../../../types";
import { usePaneAppearance } from "../../../../../../hooks/usePaneAppearance";
import { usePaneAreaFocused } from "../../../../../../hooks/usePaneAreaFocused";
import type { PaneRegistry } from "../../../../../../types";
import { useTabTitle } from "../../../../utils/useTabTitle";
import { PANE_DRAG_TYPE } from "../../../Tab/components/Pane/components/PaneHeader";
import { TabRenameInput } from "./components/TabRenameInput";

export const TAB_DRAG_TYPE = "tab";

interface TabItemProps<TData> {
	tab: Tab<TData>;
	tabs: Tab<TData>[];
	store?: unknown;
	registry: PaneRegistry<TData>;
	index: number;
	isActive: boolean;
	onSelect: () => void;
	onClose: () => void;
	onCloseOthers: () => void;
	onCloseAll: () => void;
	onRename?: (title: string | undefined) => void;
	isRenameRequested?: boolean;
	onRenameRequestHandled?: () => void;
	onFocusActivePane?: () => void;
	onClick?: () => void;
	isPreview?: boolean;
	icon?: ReactNode;
	accessory?: ReactNode;
}

export function TabItem<TData>({
	tab,
	tabs,
	store,
	registry,
	index,
	isActive,
	onSelect,
	onClose,
	onCloseOthers,
	onCloseAll,
	onRename,
	isRenameRequested = false,
	onRenameRequestHandled,
	onFocusActivePane,
	onClick,
	isPreview = false,
	icon,
	accessory,
}: TabItemProps<TData>) {
	const { t } = useLingui();
	const isCards = usePaneAppearance() === "cards";
	const isAreaFocused = usePaneAreaFocused();
	const [isEditing, setIsEditing] = useState(false);
	const [editValue, setEditValue] = useState("");
	const title = useTabTitle(tab, tabs, registry);
	const { runAfterClose, onCloseAutoFocus } = useRunAfterMenuClose();

	const restoreFocusRef = useRef<(() => void) | undefined>(undefined);

	const startEditing = () => {
		const focused = document.activeElement;
		restoreFocusRef.current =
			focused instanceof HTMLElement && focused !== document.body
				? () => focused.focus()
				: isActive
					? onFocusActivePane
					: undefined;
		setEditValue(title);
		setIsEditing(true);
	};

	useEffect(() => {
		if (!isRenameRequested) return;
		onRenameRequestHandled?.();
		if (onRename) startEditing();
	});

	useEffect(() => {
		if (isEditing) return;
		const restoreFocus = restoreFocusRef.current;
		restoreFocusRef.current = undefined;
		if (document.activeElement === document.body) restoreFocus?.();
	}, [isEditing]);

	const stopEditing = () => {
		setIsEditing(false);
	};

	const saveEdit = () => {
		const nextTitle = editValue.trim();
		if (nextTitle.length === 0) {
			onRename?.(undefined);
		} else if (nextTitle !== title) {
			onRename?.(nextTitle);
		}
		stopEditing();
	};

	const nodeRef = useRef<HTMLDivElement>(null);

	const [{ isDragging }, connectDrag] = useDrag(
		() => ({
			type: TAB_DRAG_TYPE,
			item: { tabId: tab.id, index, store },
			collect: (monitor) => ({
				isDragging: monitor.isDragging(),
			}),
		}),
		[tab.id, index, store],
	);

	// Existing pane-to-tab drop (hovering a pane over a tab switches to it)
	const [{ isOver: isPaneOver }, connectPaneDrop] = useDrop(
		() => ({
			accept: PANE_DRAG_TYPE,
			hover: () => {
				if (!isActive) onSelect();
			},
			collect: (monitor) => ({
				isOver: monitor.isOver(),
			}),
		}),
		[isActive, onSelect],
	);

	const setRef = useCallback(
		(node: HTMLDivElement | null) => {
			(nodeRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
			connectDrag(node);
			connectPaneDrop(node);
		},
		[connectDrag, connectPaneDrop],
	);

	return (
		<ContextMenu>
			<ContextMenuTrigger asChild>
				{/* biome-ignore lint/a11y/noStaticElementInteractions: clicking a tab selects it */}
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: tabs are pointer-driven; keyboard nav is out of scope here */}
				<div
					ref={setRef}
					className={cn(
						isCards
							? cn(headerTabClassName(isActive), "group relative w-full")
							: cn(
									"group relative flex h-full w-full items-center rounded-t-md transition-colors",
									isActive
										? "border border-border/70 border-b-transparent bg-background text-foreground"
										: "border border-transparent border-b-border text-muted-foreground/70 hover:bg-muted/40 hover:text-muted-foreground",
								),
						isActive && !isAreaFocused && "text-muted-foreground",
						isPaneOver && "bg-primary/5",
						isDragging && "opacity-30",
					)}
					// Select on click, not mousedown: the browser suppresses click after a
					// drag, so starting a drag (reorder, or merging a tab into a pane) no
					// longer switches the active tab mid-gesture.
					onClick={() => {
						onSelect();
						onClick?.();
					}}
				>
					{isEditing ? (
						<div className="flex h-full w-full shrink-0 items-center px-2">
							<TabRenameInput
								className="w-full min-w-0 rounded border border-border bg-background px-1 py-0.5 text-xs text-foreground outline-none focus:border-ring"
								maxLength={64}
								onCancel={stopEditing}
								onChange={setEditValue}
								onSubmit={saveEdit}
								value={editValue}
							/>
						</div>
					) : (
						<>
							<Tooltip
								delayDuration={500}
								open={isDragging ? false : undefined}
							>
								<TooltipTrigger asChild>
									{/* biome-ignore lint/a11y/noStaticElementInteractions: tab selection is handled by the wrapper's mousedown; this title element is intentionally a non-focusable div so clicking a tab never steals focus from the active pane (issue #4967) */}
									<div
										className={cn(
											"flex h-full min-w-0 flex-1 items-center gap-1.5 pr-1 text-left text-xs transition-colors",
											isCards ? "pl-2.5" : "pl-3",
										)}
										onAuxClick={(event) => {
											if (event.button === 1) {
												event.preventDefault();
												onClose();
											}
										}}
										onDoubleClick={onRename ? startEditing : undefined}
									>
										{icon && <span className="shrink-0">{icon}</span>}
										<OverflowFadeText
											className={cn("flex-1", isPreview && "italic")}
										>
											{title}
										</OverflowFadeText>
									</div>
								</TooltipTrigger>
								<TooltipContent side="bottom">{title}</TooltipContent>
							</Tooltip>
							<div
								className={cn(
									"relative flex h-full shrink-0 items-center justify-center",
									isCards ? "mr-1 w-4" : "w-7",
								)}
							>
								{accessory && (
									<span className="pointer-events-none absolute inset-0 flex items-center justify-center leading-none opacity-100 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0">
										{accessory}
									</span>
								)}
								{isCards ? (
									<button
										aria-label={t({ message: `Close ${title}` })}
										className={cn(
											HEADER_TAB_CLOSE_CLASS,
											"pointer-events-none cursor-pointer opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100",
										)}
										onClick={(event) => {
											event.stopPropagation();
											onClose();
										}}
										onMouseDown={(event) => {
											event.preventDefault();
											event.stopPropagation();
										}}
										type="button"
									>
										<XIcon className="size-3" />
									</button>
								) : (
									<Button
										aria-label={t({ message: `Close ${title}` })}
										className={cn(
											"pointer-events-none size-5 cursor-pointer text-current opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100",
											isActive ? "hover:bg-muted" : "hover:bg-foreground/10",
										)}
										onClick={(event) => {
											event.stopPropagation();
											onClose();
										}}
										onMouseDown={(event) => {
											event.preventDefault();
											event.stopPropagation();
										}}
										size="icon"
										type="button"
										variant="ghost"
									>
										<XIcon className="size-3.5" />
									</Button>
								)}
							</div>
						</>
					)}
				</div>
			</ContextMenuTrigger>
			<ContextMenuContent onCloseAutoFocus={onCloseAutoFocus}>
				{onRename && (
					<>
						<ContextMenuItem onSelect={() => runAfterClose(startEditing)}>
							<PencilIcon className="mr-2 size-4" />
							<Trans>Rename</Trans>
						</ContextMenuItem>
						<ContextMenuSeparator />
					</>
				)}
				<ContextMenuItem onSelect={onClose}>
					<XIcon className="mr-2 size-4" />
					<Trans>Close</Trans>
				</ContextMenuItem>
				<ContextMenuItem onSelect={onCloseOthers}>
					<Trans>Close Others</Trans>
				</ContextMenuItem>
				<ContextMenuItem onSelect={onCloseAll}>
					<Trans>Close All</Trans>
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}
