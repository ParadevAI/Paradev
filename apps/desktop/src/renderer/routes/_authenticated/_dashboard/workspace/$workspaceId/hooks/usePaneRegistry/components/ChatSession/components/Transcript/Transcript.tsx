import { Trans, useLingui } from "@lingui/react/macro";
import {
	isBlockingApproval,
	type OutboxEntry,
	type SessionSnapshot,
	type TurnGroup,
} from "@superset/chat/core";
import type {
	ApprovalRequest,
	Decision,
	ToolCall,
} from "@superset/chat/protocol";
import {
	MessageScroller,
	useMessageScroller,
	useMessageScrollerScrollable,
} from "@superset/chat-ui/MessageScroller";
import { ScrollToBottomButton } from "@superset/chat-ui/ScrollToBottomButton";
import { Button } from "@superset/ui/button";
import { Spinner } from "@superset/ui/spinner";
import { cn } from "@superset/ui/utils";
import {
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	type Ref,
	useCallback,
	useDeferredValue,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { env } from "renderer/env.renderer";
import { pageLinkFinder } from "../../../../utils/pageLinks";
import {
	CHAT_COLUMN_CLASSNAME,
	CHAT_SCROLLER_GUTTER_CLASSNAME,
} from "../../constants";
import type { ChatForkTarget } from "../../types";
import { ReplySelectionToolbar } from "./components/ReplySelectionToolbar";
import { TranscriptFindBar } from "./components/TranscriptFindBar";
import { TranscriptRowItem } from "./components/TranscriptRowItem";
import { useCarriedReaderPosition } from "./hooks/useCarriedReaderPosition";
import { useLoadOlderOnReach } from "./hooks/useLoadOlderOnReach";
import { useNearRows } from "./hooks/useNearRows";
import { usePluginPermissionFailures } from "./hooks/usePluginPermissionFailures";
import { useReplySelection } from "./hooks/useReplySelection";
import { useScrollAnchorKey } from "./hooks/useScrollAnchorKey";
import { useScrollbarGutter } from "./hooks/useScrollbarGutter";
import { useTranscriptFind } from "./hooks/useTranscriptFind";
import { useTranscriptWindow } from "./hooks/useTranscriptWindow";
import { ChatImageGalleryProvider } from "./providers/ChatImageGalleryProvider";
import { useNestedItems } from "./providers/NestedItemsProvider";
import { PluginPermissionFailuresProvider } from "./providers/PluginPermissionFailuresProvider";
import { TranscriptHarnessProvider } from "./providers/TranscriptHarnessProvider";
import { useTranscriptPlugins } from "./providers/TranscriptPluginsProvider";
import { copySourceText } from "./utils/copySourceText";
import { galleryImages } from "./utils/galleryImages";
import { pluginConnectCall } from "./utils/pluginConnectCall";
import { replyFooters } from "./utils/replyFooters";
import { subagentLines } from "./utils/subagentLines";
import {
	rowMessageId,
	type TranscriptRow,
	transcriptRows,
} from "./utils/transcriptRows";
import "./Transcript.css";

const findPageLinks = pageLinkFinder(env.NEXT_PUBLIC_WEB_URL);
const REMEMBER_SIZE_CLASSNAME = "[contain-intrinsic-size:auto_240px]";
const OFFSCREEN_CLASSNAME = "[content-visibility:auto]";
const RECENT_ROWS_RENDERED_IN_FULL = 30;
const SCROLL_KEYS = new Set([
	"ArrowDown",
	"ArrowUp",
	"End",
	"Home",
	"PageDown",
	"PageUp",
	" ",
]);

export type TranscriptProps = {
	sessionId: string;
	revealMessageId?: string | null;
	onMessageRevealed?: () => void;
	groups: TurnGroup[];
	snapshot: SessionSnapshot;
	approvals: ApprovalRequest[];
	outbox: OutboxEntry[];
	/** A row above the first message. */
	lead?: ReactNode;
	/** The row opened messages below it, so the reader goes to them. */
	leadOpen?: boolean;
	hasOlder: boolean;
	onLoadOlder: () => Promise<boolean>;
	onRequestItemBodies: (itemIds: readonly string[]) => void;
	onRespond: (approvalId: string, decision: Decision) => void;
	onFork?: ((target: ChatForkTarget) => void) | undefined;
	canForkToWorktree?: boolean;
	/** The pane has focus, so ⌘F opens the find bar here. */
	isActive?: boolean;
	/** The reader closed the find bar; focus belongs back in the composer. */
	onCloseFind?: (() => void) | undefined;
	/** Puts text picked from a reply in this chat's composer. */
	onQuote?: ((text: string) => void) | undefined;
	ref?: Ref<TranscriptHandle>;
};

export type TranscriptHandle = { openFind: () => void };

function isWork(row: TranscriptRow | undefined): boolean {
	if (!row) return false;
	if (row.kind === "working" || row.kind === "tool_run") return true;
	return (
		row.kind === "item" &&
		(row.item.kind === "tool_call" || row.item.kind === "reasoning")
	);
}

function isPrompt(row: TranscriptRow | undefined): boolean {
	if (!row) return false;
	return (
		row.kind === "outbox" ||
		(row.kind === "item" && row.item.kind === "user_message")
	);
}

function proseTopPadding(
	row: TranscriptRow,
	previous: TranscriptRow | undefined,
): string | false {
	if (row.kind === "working")
		return previous?.kind === "changed_files" ||
			(previous?.kind === "item" && previous.item.kind === "agent_message")
			? "pt-2"
			: false;
	if (row.kind !== "item" || row.item.kind !== "agent_message") return false;
	return isWork(previous) || isPrompt(previous) ? "pt-1" : "pt-3";
}

export function Transcript({
	approvals,
	canForkToWorktree,
	groups,
	hasOlder,
	isActive = false,
	lead,
	leadOpen = false,
	onCloseFind,
	onFork,
	onLoadOlder,
	onRequestItemBodies,
	onRespond,
	onMessageRevealed,
	onQuote,
	outbox,
	ref,
	revealMessageId = null,
	sessionId,
	snapshot,
}: TranscriptProps) {
	const { t } = useLingui();
	const plugins = useTranscriptPlugins();
	const [viewportRef, scrollbarGutter, viewport] =
		useScrollbarGutter<HTMLDivElement>();
	const replySelection = useReplySelection({
		viewport,
		resetKey: sessionId,
		enabled: onQuote !== undefined,
	});
	const scroller = useMessageScroller();
	const scrollerRef = useRef(scroller);
	scrollerRef.current = scroller;
	const scrollable = useMessageScrollerScrollable();
	const awayFromEndRef = useRef(scrollable.end);
	awayFromEndRef.current = scrollable.end;
	const readerScrolledAway = useRef(false);
	useEffect(() => {
		if (!scrollable.end) readerScrolledAway.current = false;
	}, [scrollable.end]);
	const markReaderScroll = useCallback(() => {
		readerScrolledAway.current = true;
	}, []);
	const onViewportKeyDown = useCallback(
		(event: KeyboardEvent<HTMLDivElement>) => {
			if (SCROLL_KEYS.has(event.key)) readerScrolledAway.current = true;
		},
		[],
	);
	const onViewportPointerDown = useCallback(
		(event: PointerEvent<HTMLDivElement>) => {
			if (event.target !== event.currentTarget) return;
			readerScrolledAway.current = true;
			// The scroller counts only wheel, touch and scroll keys as the reader's own scroll.
			event.currentTarget.dispatchEvent(
				new WheelEvent("wheel", { bubbles: true }),
			);
		},
		[],
	);

	const [entryOverrides, setEntryOverrides] = useState<
		ReadonlyMap<string, boolean>
	>(new Map());
	const isEntryCollapsed = useCallback(
		(entryKey: string, defaultCollapsed: boolean) =>
			entryOverrides.get(entryKey) ?? defaultCollapsed,
		[entryOverrides],
	);
	const onToggleEntry = useCallback((entryKey: string, collapsed: boolean) => {
		setEntryOverrides((previous) => new Map(previous).set(entryKey, collapsed));
	}, []);

	const pendingApprovalTargets = useMemo(() => {
		const targets = new Set<string>();
		for (const approval of approvals) {
			targets.add(approval.id);
			if (approval.targetItemId) targets.add(approval.targetItemId);
		}
		return targets;
	}, [approvals]);

	const commandsInApprovals = useMemo(() => {
		const ids = new Set<string>();
		for (const approval of approvals) {
			const target = approval.targetItemId
				? snapshot.items.get(approval.targetItemId)?.item
				: undefined;
			if (
				target?.kind === "tool_call" &&
				(target as ToolCall).toolKind === "execute" &&
				(target as ToolCall).title === approval.title
			) {
				ids.add(target.id);
			}
		}
		return ids;
	}, [approvals, snapshot.items]);

	const { childrenByParent } = useNestedItems();
	const permissionFailures = usePluginPermissionFailures(snapshot);
	const rows = useMemo(
		() =>
			replyFooters(
				transcriptRows(
					groups,
					outbox,
					pendingApprovalTargets,
					findPageLinks,
					commandsInApprovals,
					(tool) =>
						subagentLines(tool, childrenByParent.get(tool.id)) !== null ||
						pluginConnectCall(tool) !== null ||
						permissionFailures.has(tool.id),
				),
			),
		[
			groups,
			outbox,
			pendingApprovalTargets,
			commandsInApprovals,
			childrenByParent,
			permissionFailures,
		],
	);

	useEffect(() => {
		const opened = rows.filter(
			(row) =>
				row.kind === "tool_run" &&
				!row.defaultCollapsed &&
				!entryOverrides.has(row.key),
		);
		if (opened.length === 0) return;
		setEntryOverrides((previous) => {
			const next = new Map(previous);
			for (const row of opened) next.set(row.key, false);
			return next;
		});
	}, [rows, entryOverrides]);

	const gallery = useMemo(() => galleryImages(rows), [rows]);
	const availableCommands = snapshot.session?.availableCommands;
	const commands = useMemo(
		() => new Map(availableCommands?.map((command) => [command.name, command])),
		[availableCommands],
	);
	const { seenRowKeys, observeRow } = useNearRows(
		rows,
		viewport,
		onRequestItemBodies,
	);

	const anchorRowKey = useScrollAnchorKey(rows, outbox, {
		turnRunning: groups.at(-1)?.turn?.status === "running",
		readerScrolledAway,
	});
	useEffect(() => {
		if (anchorRowKey === null) return;
		scrollerRef.current.scrollToEnd({ behavior: "smooth" });
	}, [anchorRowKey]);

	const goToStart = useRef(false);
	useEffect(() => {
		goToStart.current = leadOpen;
	}, [leadOpen]);
	const overflows = scrollable.start || scrollable.end;
	const sending = outbox.length > 0;
	useEffect(() => {
		if (sending) goToStart.current = false;
		// Before the opened rows have a height the scroller is at its end, and would follow it down.
		if (!goToStart.current || !overflows) return;
		goToStart.current = false;
		readerScrolledAway.current = true;
		scrollerRef.current.scrollToStart({ behavior: "instant" });
	}, [overflows, sending]);

	const carriedRowKey = useCarriedReaderPosition({
		sessionId,
		rows,
		viewport,
		awayFromEndRef,
		scrollerRef,
	});

	const find = useTranscriptFind({
		rows,
		onRequestItemBodies,
		installedPlugins: plugins,
		snapshot,
		viewport,
		isActive,
		isEntryCollapsed,
		onToggleEntry,
		scrollToMessage: scroller.scrollToMessage,
		onClose: onCloseFind,
	});
	useImperativeHandle(ref, () => ({ openFind: find.show }), [find.show]);
	// A search covers the whole conversation, so it pages every turn in.
	const olderPages = useLoadOlderOnReach({
		hasOlder,
		onLoadOlder,
		eager: find.isOpen,
	});

	const revealRowKey = useMemo(
		() =>
			revealMessageId === null
				? null
				: (rows.find((row) => rowMessageId(row) === revealMessageId)?.key ??
					null),
		[rows, revealMessageId],
	);
	const findMountsAll = useDeferredValue(find.isOpen);
	const transcriptWindow = useTranscriptWindow({
		rows,
		viewport,
		sessionId,
		pinnedRowKeys: [
			anchorRowKey,
			findMountsAll ? (rows[0]?.key ?? null) : null,
			find.currentRowKey,
			revealRowKey,
			carriedRowKey,
		],
		observeRow,
		awayFromEnd: scrollable.end,
		find: { isOpen: find.isOpen, mountsAll: findMountsAll },
	});
	const { holdRevealUntilScrollEnds } = transcriptWindow;

	useEffect(() => {
		if (revealMessageId === null) return;
		holdRevealUntilScrollEnds();
		scrollerRef.current.scrollToMessage(revealMessageId, {
			align: "start",
			behavior: "smooth",
		});
		onMessageRevealed?.();
	}, [revealMessageId, onMessageRevealed, holdRevealUntilScrollEnds]);

	const firstPendingApprovalId = approvals.find(isBlockingApproval)?.id ?? null;
	useEffect(() => {
		if (!firstPendingApprovalId || !awayFromEndRef.current) return;
		scrollerRef.current.scrollToMessage(firstPendingApprovalId, {
			align: "nearest",
		});
	}, [firstPendingApprovalId]);

	const latestFooter = rows.findLastIndex((row) => row.kind === "reply_footer");
	const contentChildren = rows
		.slice(transcriptWindow.startIndex)
		.map((row, offset) => {
			const index = transcriptWindow.startIndex + offset;
			const recent = index >= rows.length - RECENT_ROWS_RENDERED_IN_FULL;
			return (
				<TranscriptRowItem
					canForkToWorktree={canForkToWorktree}
					className={cn(
						REMEMBER_SIZE_CLASSNAME,
						row.groupStart && "chat-turn-start",
						row.kind === "reply_footer" &&
							index !== latestFooter &&
							"chat-previous-footer",
						!recent && OFFSCREEN_CLASSNAME,
						row.kind === "changed_files" ? "px-4" : "px-4 pb-1",
						proseTopPadding(row, rows[index - 1]),
					)}
					commands={commands}
					childrenByParent={childrenByParent}
					isEntryCollapsed={isEntryCollapsed}
					key={row.key}
					messageId={rowMessageId(row)}
					onFork={onFork}
					onRespond={onRespond}
					onToggleEntry={onToggleEntry}
					rendered={
						recent ||
						row.key === anchorRowKey ||
						seenRowKeys.has(row.key) ||
						row.key === find.currentRowKey ||
						row.key === revealRowKey ||
						row.key === carriedRowKey
					}
					row={row}
					registerRow={transcriptWindow.registerRow}
					snapshot={snapshot}
				/>
			);
		});

	return (
		<MessageScroller.Root
			data-theme-surface="chat"
			className="relative flex min-h-0 min-w-0 flex-1 flex-col"
		>
			<ChatImageGalleryProvider images={gallery}>
				<TranscriptFindBar
					currentIndex={find.currentIndex}
					inputRef={find.inputRef}
					isOpen={find.isOpen}
					loading={
						find.loading || (find.isOpen && hasOlder && !olderPages.failed)
					}
					matchCount={find.matchCount}
					onClose={find.close}
					onNext={find.next}
					onPrevious={find.previous}
					onQueryChange={find.setQuery}
					query={find.query}
				/>
				<MessageScroller.Viewport
					data-chat-viewport=""
					aria-label={t({ message: "Messages" })}
					className={cn(
						"ph-mask min-h-0 flex-1 overflow-y-auto outline-none [scrollbar-gutter:stable_both-edges]",
						CHAT_SCROLLER_GUTTER_CLASSNAME,
					)}
					onCopy={copySourceText}
					onKeyDown={onViewportKeyDown}
					onMouseUp={replySelection.onMouseUp}
					onPointerDown={onViewportPointerDown}
					onTouchMove={markReaderScroll}
					onWheel={markReaderScroll}
					ref={viewportRef}
					style={
						{ "--scrollbar-gutter": `${scrollbarGutter}px` } as CSSProperties
					}
				>
					{hasOlder && (
						<div
							className={cn(
								CHAT_COLUMN_CLASSNAME,
								"flex h-10 items-center justify-center",
							)}
							ref={olderPages.sentinelRef}
						>
							{olderPages.failed ? (
								<Button onClick={olderPages.retry} size="sm" variant="ghost">
									<Trans>Couldn't load earlier messages. Retry</Trans>
								</Button>
							) : (
								olderPages.loading && <Spinner className="size-4" />
							)}
						</div>
					)}
					{lead && (
						<div className={cn(CHAT_COLUMN_CLASSNAME, "px-4 pt-4")}>{lead}</div>
					)}
					{transcriptWindow.startIndex > 0 && (
						<div
							aria-hidden="true"
							ref={transcriptWindow.spacerRef}
							style={{ height: transcriptWindow.spacerHeight }}
						/>
					)}
					<MessageScroller.Content
						className={cn(
							CHAT_COLUMN_CLASSNAME,
							"flex select-text flex-col pt-4 pb-8",
						)}
					>
						<TranscriptHarnessProvider value={snapshot.session?.harness}>
							<PluginPermissionFailuresProvider value={permissionFailures}>
								{contentChildren}
							</PluginPermissionFailuresProvider>
						</TranscriptHarnessProvider>
					</MessageScroller.Content>
				</MessageScroller.Viewport>
				<div className="pointer-events-none absolute inset-x-0 bottom-9 flex justify-center">
					<ScrollToBottomButton />
				</div>
				{replySelection.selection && onQuote && viewport && (
					<ReplySelectionToolbar
						anchor={replySelection.selection.anchor}
						boundary={viewport}
						onAddToChat={() => replySelection.commit(onQuote)}
						onCopied={replySelection.dismiss}
						ref={replySelection.toolbarRef}
						text={replySelection.selection.text}
					/>
				)}
			</ChatImageGalleryProvider>
		</MessageScroller.Root>
	);
}
