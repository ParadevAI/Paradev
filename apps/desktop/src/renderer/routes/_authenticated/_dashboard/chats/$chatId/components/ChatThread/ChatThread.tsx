import {
	type ChatState,
	messagesAndThreadEvents,
	toThreadItems,
} from "@superset/chats-core";
import type { FailedTurn, LiveTurn, LiveTurns } from "@superset/chats-sync";
import { olderMessagesOf } from "@superset/chats-sync";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { cn } from "@superset/ui/utils";
import {
	Fragment,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";
import { LuLoader } from "react-icons/lu";
import type { MessageHighlight } from "../../hooks/useMessageJump";
import { type MessageActions, MessageItem } from "../MessageItem";
import { ThreadTime } from "../ThreadTime";
import { EventLine } from "./components/EventLine";
import { TurnStatusLine } from "./components/TurnStatusLine";
import { WorkingRow } from "./components/WorkingRow";
import { foldEventStretches } from "./utils/eventStretches";

const NEAR_BOTTOM_PX = 120;

interface ChatThreadProps {
	state: ChatState;
	chatId: string;
	isGroup: boolean;
	isThread?: boolean;
	now: Date;
	highlight: MessageHighlight | null;
	actions: MessageActions;
	onLoadOlder: () => void;
	/** Shown above everything, however much of the history is loaded. */
	top?: ReactNode;
	/** Shown above the oldest message once the whole history is loaded. */
	intro: ReactNode;
	/** Devs at work in this chat, shown after the newest message. */
	working: LiveTurn[];
	/** Every Dev's turn in flight, for the turns nested in the ones shown. */
	live: LiveTurns;
	/** The Devs' last turns here that couldn't finish, shown after the newest message. */
	failures: FailedTurn[];
	/** Whether the person sees what a Dev does, or only that it is working. */
	showsWork: (devId: string) => boolean;
	/** Loads what a running turn did before what is shown of it. */
	onLoadOlderWork?: (turnId: string) => void;
	/** How far down the reader is, null at the bottom. Given from outside, it brings them back there. */
	scrollPlace?: RefObject<number | null>;
}

/**
 * A chat's messages in a centred column, newest at the bottom. It stays at
 * the bottom while the reader is there, and keeps their place when older
 * messages load in above.
 */
export function ChatThread({
	state,
	chatId,
	isGroup,
	isThread,
	now,
	highlight,
	actions,
	onLoadOlder,
	top,
	intro,
	working,
	live,
	failures,
	showsWork,
	onLoadOlderWork,
	scrollPlace,
}: ChatThreadProps) {
	const messages = useMemo(
		() => messagesAndThreadEvents(state, chatId),
		[state, chatId],
	);
	const rows = useMemo(
		() =>
			foldEventStretches(
				toThreadItems(
					isGroup
						? messages
						: messages.filter((message) => !message.automationChange),
				),
			),
		[messages, isGroup],
	);
	const older = olderMessagesOf(state, chatId);
	const scrollerRef = useRef<HTMLDivElement>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);
	const ownPlace = useRef<number | null>(null);
	const place = scrollPlace ?? ownPlace;
	const anchor = useRef<{ firstId: string; height: number } | null>(null);
	const firstId = messages[0]?.id;
	const lastId = messages.at(-1)?.id;
	const streamed = working.reduce(
		(size, turn) =>
			size +
			turn.stream.blocks.reduce(
				(sum, block) => sum + 1 + ("text" in block ? block.text.length : 0),
				0,
			),
		0,
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the ends of the list change
	useLayoutEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) return;
		const before = anchor.current;
		if (place.current === null) {
			scroller.scrollTop = scroller.scrollHeight;
		} else if (!before) {
			scroller.scrollTop = place.current;
		} else if (firstId && before.firstId !== firstId) {
			scroller.scrollTop += scroller.scrollHeight - before.height;
		}
		anchor.current = firstId
			? { firstId, height: scroller.scrollHeight }
			: null;
	}, [firstId, lastId, working.length, streamed]);

	// Content that grows after it is drawn (a picture that loads) must not push the newest message out of view.
	useEffect(() => {
		const scroller = scrollerRef.current;
		const content = scroller?.firstElementChild;
		if (!scroller || !content) return;
		const observer = new ResizeObserver(() => {
			if (place.current === null) scroller.scrollTop = scroller.scrollHeight;
		});
		observer.observe(content);
		return () => observer.disconnect();
	}, [place]);

	useEffect(() => {
		const sentinel = sentinelRef.current;
		const scroller = scrollerRef.current;
		if (!sentinel || !scroller || !older.hasMore || older.loading) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry?.isIntersecting) onLoadOlder();
			},
			{ root: scroller, rootMargin: "200px 0px 0px 0px" },
		);
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [older.hasMore, older.loading, onLoadOlder]);

	return (
		<div
			ref={scrollerRef}
			onScroll={(event) => {
				const el = event.currentTarget;
				const below = el.scrollHeight - el.scrollTop - el.clientHeight;
				place.current = below < NEAR_BOTTOM_PX ? null : el.scrollTop;
			}}
			className="ph-mask min-h-0 flex-1 overflow-y-auto pb-7 [mask-image:linear-gradient(to_bottom,transparent,black_16px,black_calc(100%-28px),transparent)]"
		>
			<div
				className={cn(
					"mx-auto w-full max-w-[720px]",
					rows.length === 0 && "flex min-h-full flex-col",
				)}
			>
				{top}
				{older.hasMore ? (
					<div
						ref={sentinelRef}
						className="flex justify-center py-3 text-muted-foreground"
					>
						{older.loading && (
							<SpinningIcon
								icon={LuLoader}
								className="size-4 animate-[spin_1s_steps(60)_infinite]"
							/>
						)}
					</div>
				) : (
					intro
				)}
				{rows.map((item) => {
					if (item.kind === "eventStretch") {
						return (
							<EventLine
								key={item.key}
								state={state}
								stretch={item}
								isGroup={isGroup}
								isInThread={isThread}
								now={now}
								highlight={highlight}
								onTalk={actions.reply}
							/>
						);
					}
					if (item.kind === "day" || item.kind === "time") {
						return (
							<ThreadTime
								key={item.key}
								at={item.at}
								now={now}
								showsDay={item.kind === "day"}
							/>
						);
					}
					if (item.kind !== "message") return null;
					const cards = item.tasks ?? [];
					const lastCard = cards.findLastIndex(
						(card) => !card.automationChange,
					);
					return (
						<Fragment key={item.key}>
							<MessageItem
								state={state}
								message={item.message}
								first={item.first}
								last={item.last && lastCard === -1}
								isGroup={isGroup}
								isHighlighted={item.message.id === highlight?.id}
								actions={actions}
							/>
							{cards.map((card, index) => (
								<MessageItem
									key={card.id}
									state={state}
									message={card}
									first={false}
									last={item.last && index === lastCard}
									isGroup={isGroup}
									isHighlighted={card.id === highlight?.id}
									actions={actions}
								/>
							))}
						</Fragment>
					);
				})}
				{working.map((turn) => (
					<WorkingRow
						key={turn.devId}
						state={state}
						live={live}
						turn={turn}
						isGroup={isGroup}
						showsWork={showsWork(turn.devId)}
						onLoadOlderWork={onLoadOlderWork}
					/>
				))}
				{failures.map((failure) => (
					<div key={failure.devId} className="px-4 pt-1.5">
						<TurnStatusLine
							name={state.devs[failure.devId]?.name ?? ""}
							status="failed"
						/>
					</div>
				))}
			</div>
		</div>
	);
}
