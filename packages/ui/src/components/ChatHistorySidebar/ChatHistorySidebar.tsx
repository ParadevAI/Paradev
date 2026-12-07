"use client";

import { useLingui } from "@lingui/react/macro";
import { AnimatePresence, motion } from "motion/react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { cn } from "../../lib/utils";
import { type Point, useSafeTriangleHover } from "./hooks/useSafeTriangleHover";
import "./chat-history-rail.css";

export type ChatHistorySidebarMessage = {
	id: string;
	role: "user" | "assistant";
	preview: string;
};

export type ChatHistorySidebarProps = {
	messages: ChatHistorySidebarMessage[];
	activeMessageIds?: string[];
	onMessageSelect?: (message: ChatHistorySidebarMessage) => void;
	className?: string;
};

const MIN_ITEMS = 4;
const OVERSCAN_ROWS = 8;
const INITIAL_ROWS = 64;
const DEFAULT_ROW_HEIGHT = 10;

type RailItem = {
	message: ChatHistorySidebarMessage;
	response?: string;
};

function toRailItems(messages: ChatHistorySidebarMessage[]): RailItem[] {
	return messages.flatMap((message, index) => {
		if (message.role !== "user") return [];
		const next = messages[index + 1];
		return [
			{
				message,
				response: next?.role === "assistant" ? next.preview : undefined,
			},
		];
	});
}

type RowWindow = {
	start: number;
	end: number;
	rowHeight: number;
};

function measureRowWindow(list: HTMLElement): RowWindow {
	const rowHeight =
		list.querySelector<HTMLElement>(".chat-history-rail-row")?.offsetHeight ||
		DEFAULT_ROW_HEIGHT;
	return {
		start: Math.max(0, Math.floor(list.scrollTop / rowHeight) - OVERSCAN_ROWS),
		end:
			Math.ceil((list.scrollTop + list.clientHeight) / rowHeight) +
			OVERSCAN_ROWS,
		rowHeight,
	};
}

type HoveredRow = {
	item: RailItem;
	top: number;
};

export function ChatHistorySidebar({
	messages,
	activeMessageIds,
	onMessageSelect,
	className,
}: ChatHistorySidebarProps) {
	const { t } = useLingui();
	const wrapperRef = useRef<HTMLElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const [hovered, setHovered] = useState<HoveredRow | null>(null);
	const safeTriangle = useSafeTriangleHover<HoveredRow>({
		onOpen: setHovered,
		onClose: () => setHovered(null),
	});

	const [rowWindow, setRowWindow] = useState<RowWindow>({
		start: 0,
		end: INITIAL_ROWS,
		rowHeight: DEFAULT_ROW_HEIGHT,
	});
	const [focusedId, setFocusedId] = useState<string | null>(null);

	const items = toRailItems(messages);
	const isShown = items.length >= MIN_ITEMS;
	const activeIndexes = activeMessageIds
		? items.flatMap((item, index) =>
				activeMessageIds.includes(item.message.id) ? [index] : [],
			)
		: [];
	const firstActiveIndex = activeIndexes.at(0);
	const lastActiveIndex = activeIndexes.at(-1);

	const updateRowWindow = useCallback(() => {
		const list = listRef.current;
		if (list == null) return;
		const next = measureRowWindow(list);
		setRowWindow((current) =>
			current.start === next.start &&
			current.end === next.end &&
			current.rowHeight === next.rowHeight
				? current
				: next,
		);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the row count changes
	useLayoutEffect(updateRowWindow, [items.length]);

	useEffect(() => {
		const list = listRef.current;
		if (!isShown || list == null) return;
		const observer = new ResizeObserver(updateRowWindow);
		observer.observe(list);
		return () => observer.disconnect();
	}, [isShown, updateRowWindow]);

	useLayoutEffect(() => {
		if (hovered != null || firstActiveIndex == null || lastActiveIndex == null)
			return;
		const list = listRef.current;
		if (list == null) return;
		const rowHeight = rowWindow.rowHeight;
		let target = list.scrollTop;
		const lastRowBottom = (lastActiveIndex + 1) * rowHeight;
		if (lastRowBottom > target + list.clientHeight) {
			target = lastRowBottom - list.clientHeight + 1;
		}
		if (firstActiveIndex * rowHeight < target) {
			target = firstActiveIndex * rowHeight;
		}
		if (target !== list.scrollTop) {
			list.scrollTop = target;
			updateRowWindow();
		}
	}, [
		firstActiveIndex,
		lastActiveIndex,
		hovered,
		rowWindow.rowHeight,
		updateRowWindow,
	]);

	if (!isShown) return null;

	const start = Math.min(rowWindow.start, items.length);
	const end = Math.min(rowWindow.end, items.length);
	const focusedIndex = items.findIndex((item) => item.message.id === focusedId);
	const focusedIndexes =
		focusedIndex >= 0
			? [focusedIndex - 1, focusedIndex, focusedIndex + 1].filter(
					(index) => index >= 0 && index < items.length,
				)
			: [];
	const rowIndexes = [
		...focusedIndexes.filter((index) => index < start),
		...Array.from({ length: end - start }, (_, i) => start + i),
		...focusedIndexes.filter((index) => index >= end),
	];

	const handleRowEnter = (
		row: HTMLElement,
		item: RailItem,
		enterPoint?: Point,
	) => {
		const wrapper = wrapperRef.current;
		if (!wrapper) return;
		const rowRect = row.getBoundingClientRect();
		const wrapperRect = wrapper.getBoundingClientRect();
		safeTriangle.rowPointerEnter(
			item.message.id,
			{
				item,
				top: rowRect.top - wrapperRect.top + rowRect.height / 2,
			},
			enterPoint,
		);
	};

	return (
		<nav
			ref={wrapperRef}
			aria-label={t({
				message: "User messages",
			})}
			className={cn("chat-history-rail relative", className)}
			onPointerMove={(event) =>
				safeTriangle.containerPointerMove({
					x: event.clientX,
					y: event.clientY,
				})
			}
			onPointerLeave={() => safeTriangle.containerPointerLeave()}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) {
					safeTriangle.forceClose();
				}
			}}
		>
			<div
				ref={listRef}
				className="chat-history-rail-list relative flex max-h-[min(70vh,40rem)] flex-col overflow-y-auto overscroll-contain [scrollbar-width:none]"
				onScroll={updateRowWindow}
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget)) {
						setFocusedId(null);
					}
				}}
			>
				{rowIndexes.flatMap((index, i) => {
					const item = items[index];
					if (item == null) return [];
					const position = index + 1;
					const gap = index - (i === 0 ? 0 : (rowIndexes[i - 1] ?? 0) + 1);
					const row = (
						<button
							key={item.message.id}
							type="button"
							aria-current={
								activeMessageIds?.includes(item.message.id) ? "true" : undefined
							}
							aria-label={t({
								message: `Jump to user message ${position}`,
							})}
							className="chat-history-rail-row group flex h-2.5 w-9 shrink-0 cursor-pointer items-center outline-none"
							onClick={() => onMessageSelect?.(item.message)}
							onPointerEnter={(event) =>
								handleRowEnter(event.currentTarget, item, {
									x: event.clientX,
									y: event.clientY,
								})
							}
							onPointerLeave={(event) =>
								safeTriangle.rowPointerLeave(item.message.id, {
									x: event.clientX,
									y: event.clientY,
								})
							}
							onFocus={(event) => {
								setFocusedId(item.message.id);
								handleRowEnter(event.currentTarget, item);
							}}
						>
							<span className="flex h-0.5 w-[30px] items-center">
								<span className="chat-history-rail-marker" />
							</span>
						</button>
					);
					if (gap === 0) return [row];
					return [
						<div
							key={`gap-${item.message.id}`}
							className="shrink-0"
							style={{ height: gap * rowWindow.rowHeight }}
						/>,
						row,
					];
				})}
				<div
					className="shrink-0"
					style={{
						height:
							(items.length - 1 - (rowIndexes.at(-1) ?? -1)) *
							rowWindow.rowHeight,
					}}
				/>
			</div>
			<AnimatePresence>
				{hovered && (
					<motion.div
						ref={safeTriangle.setCardElement}
						onPointerEnter={safeTriangle.cardPointerEnter}
						className="absolute left-full z-50 w-80 -translate-y-1/2 overflow-hidden rounded-xl bg-popover/95 p-2 text-sm leading-5 text-popover-foreground shadow-xl ring-[0.5px] ring-border backdrop-blur-sm"
						initial={{ opacity: 0, top: hovered.top }}
						animate={{ opacity: 1, top: hovered.top }}
						exit={{ opacity: 0, pointerEvents: "none" }}
						transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
					>
						<div className="truncate font-medium">
							{hovered.item.message.preview}
						</div>
						{hovered.item.response && (
							<p className="mt-1 line-clamp-3 text-muted-foreground">
								{hovered.item.response}
							</p>
						)}
					</motion.div>
				)}
			</AnimatePresence>
		</nav>
	);
}
