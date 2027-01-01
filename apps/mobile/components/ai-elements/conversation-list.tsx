import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import {
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { ConversationListComponent } from "./conversation-list.types";

const AT_BOTTOM_THRESHOLD = 48;
const MAINTAIN_SCROLL_AT_END = {
	animated: false,
	on: { dataChange: true, layout: true },
};
const HIDDEN = { opacity: 0 };
// The library's default of 100 mounts up to three times the rows before the first paint.
// Do not widen drawDistance after load instead: short rows then shrink at the end and shift the chat.
const ESTIMATED_ROW_HEIGHT = 180;

/** Opens at its end before it is seen, as desktop's MessageScroller does in a layout effect. */
export const ConversationList: ConversationListComponent = ({
	ref,
	onLoad,
	onAtBottomChange,
	onScroll,
	onScrollBeginDrag,
	onScrollEndDrag,
	onTouchStart,
	onContentSizeChange,
	onLayout,
	onTiming,
	loadingOlder = false,
	...listProps
}) => {
	const listRef = useRef<LegendListRef>(null);
	const [isDragging, setIsDragging] = useState(false);
	const touched = useRef(false);
	const viewportHeight = useRef(0);
	const contentHeight = useRef(0);
	const fitted = useRef(false);
	const data = useRef(listProps.data);
	data.current = listProps.data;
	const keyExtractor = useRef(listProps.keyExtractor);
	keyExtractor.current = listProps.keyExtractor;
	const reportedOffset = useRef(0);
	const holding = useRef(false);
	const sizedData = useRef(listProps.data);
	const [fits, setFits] = useState(false);
	const [shown, setShown] = useState(false);
	const loaded = useRef(false);
	const ownScrollsBeforeLoad = useRef(0);
	const sized = useRef(false);
	const scrolled = useRef(false);
	useImperativeHandle(ref, () => ({
		scrollToEnd: (options) => listRef.current?.scrollToEnd(options),
		reveal: ({ index, top, bottom }) =>
			void listRef.current?.scrollItemIntoView({
				item: data.current[index],
				viewportMargin: { start: top, end: bottom },
			}),
	}));

	const hold = useCallback((key?: string) => {
		const state = listRef.current?.getState();
		// Until the phone reports a correction, the list would hold at the old offset.
		const reported =
			state && Math.abs(state.scroll - reportedOffset.current) < 1;
		if (!reported || state.isFollowingEnd) return;
		listRef.current?.anchorVisibleContent({ key });
		holding.current = key !== undefined;
	}, []);

	// The list keeps its first visible row in place. At the top that is a row of
	// the new page, not measured yet, in the room under the header. The first row
	// can join that page under a new key, so hold the second until a scroll.
	const holdSecondRow = useCallback(() => {
		const second = data.current[1];
		const key = second && keyExtractor.current?.(second, 1);
		if (loadingOlder && key && listRef.current?.getState().start === 0)
			hold(key);
	}, [loadingOlder, hold]);
	useEffect(holdSecondRow, [holdSecondRow]);

	const handleScroll = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			const { contentOffset, contentSize, layoutMeasurement } =
				event.nativeEvent;
			reportedOffset.current = contentOffset.y;
			if (onTiming && !scrolled.current) {
				scrolled.current = true;
				onTiming(`first scroll y=${Math.round(contentOffset.y)}`);
			}
			const distanceFromBottom =
				contentSize.height - layoutMeasurement.height - contentOffset.y;
			onAtBottomChange(distanceFromBottom < AT_BOTTOM_THRESHOLD);
			holdSecondRow();
			onScroll?.(event);
		},
		[onAtBottomChange, onScroll, onTiming, holdSecondRow],
	);

	const handleScrollBeginDrag = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			setIsDragging(true);
			onScrollBeginDrag?.(event);
		},
		[onScrollBeginDrag],
	);

	const handleTouchStart = useCallback<NonNullable<typeof onTouchStart>>(
		(event) => {
			touched.current = true;
			// A tapped row grows down from its top, also one above the held row.
			if (holding.current && !loadingOlder) hold();
			onTouchStart?.(event);
		},
		[onTouchStart, loadingOlder, hold],
	);

	// Rows mount at estimated heights and grow as their markdown measures,
	// which maintainScrollAtEnd does not follow, so a thread that loads after
	// mount opened at its top. Follow that growth until the reader touches.
	const handleContentSizeChange = useCallback(
		(width: number, height: number) => {
			contentHeight.current = height;
			if (onTiming && !sized.current) {
				sized.current = true;
				onTiming(
					`first content size h=${Math.round(height)} viewport=${Math.round(viewportHeight.current)}`,
				);
			}
			const dataGrew = data.current !== sizedData.current;
			sizedData.current = data.current;
			if (viewportHeight.current > 0) {
				// Scrolling a chat shorter than the list to its end overshoots for a frame.
				const fit = height <= viewportHeight.current;
				if (!fit && (!touched.current || (fitted.current && dataGrew))) {
					if (!loaded.current) ownScrollsBeforeLoad.current += 1;
					listRef.current?.scrollToEnd({ animated: false });
				}
				fitted.current = fit;
				setFits(fit);
			}
			onContentSizeChange?.(width, height);
		},
		[onContentSizeChange, onTiming],
	);

	const handleLoad = useCallback<NonNullable<typeof onLoad>>(
		(info) => {
			loaded.current = true;
			onTiming?.(
				`ready elapsed=${info.elapsedTimeInMs} ownScrollToEndBeforeLoad=${ownScrollsBeforeLoad.current}`,
			);
			setShown(true);
			onLoad?.(info);
		},
		[onLoad, onTiming],
	);

	const handleLayout = useCallback<NonNullable<typeof onLayout>>(
		(event) => {
			viewportHeight.current = event.nativeEvent.layout.height;
			if (contentHeight.current > 0) {
				fitted.current = contentHeight.current <= viewportHeight.current;
				setFits(fitted.current);
			}
			onLayout?.(event);
		},
		[onLayout],
	);

	const handleScrollEndDrag = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			setIsDragging(false);
			onScrollEndDrag?.(event);
		},
		[onScrollEndDrag],
	);

	return (
		// Not alignItemsAtEnd: bottom-anchoring short threads means ANY item
		// growth (expanding a tool card) shoves the whole thread upward.
		// Top-aligned short threads grow downward instead, so the tapped
		// trigger stays put; long threads are unaffected.
		<LegendList
			estimatedItemSize={ESTIMATED_ROW_HEIGHT}
			initialScrollAtEnd
			keyboardShouldPersistTaps="handled"
			// No `itemLayout` trigger on purpose: re-pinning when an item grows
			// makes expanding a collapsible (tool card) yank the whole list up,
			// so the chevron the user just tapped jumps away. Streaming still
			// sticks to bottom via `dataChange` (every chunk replaces the data
			// array) and `layout` covers keyboard/list resizes. Off while a
			// finger drags, or each chunk pulls the reader back down.
			maintainScrollAtEnd={isDragging || fits ? false : MAINTAIN_SCROLL_AT_END}
			maintainScrollAtEndThreshold={0.15}
			recycleItems={false}
			{...listProps}
			style={[
				listProps.style,
				shown || listProps.data.length === 0 ? null : HIDDEN,
			]}
			onLoad={handleLoad}
			onScroll={handleScroll}
			onScrollBeginDrag={handleScrollBeginDrag}
			onScrollEndDrag={handleScrollEndDrag}
			onTouchStart={handleTouchStart}
			onContentSizeChange={handleContentSizeChange}
			onLayout={handleLayout}
			ref={listRef}
		/>
	);
};
