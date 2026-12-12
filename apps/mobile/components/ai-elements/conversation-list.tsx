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
import { revealDelay } from "./conversation-reveal";

const AT_BOTTOM_THRESHOLD = 48;
const MAINTAIN_SCROLL_AT_END = {
	animated: false,
	on: { dataChange: true, layout: true },
};
const HIDDEN = { opacity: 0 };

/**
 * Opens at the end before it is seen, as desktop's MessageScroller does in a
 * layout effect: hidden until its rows stop growing. `onLoad` fires once shown.
 */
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
	const sizedData = useRef(listProps.data);
	const [fits, setFits] = useState(false);
	const [shown, setShown] = useState(false);
	const firstLayoutAt = useRef<number | null>(null);
	const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const onLoadRef = useRef(onLoad);
	onLoadRef.current = onLoad;
	const scheduleReveal = useCallback(() => {
		const now = Date.now();
		firstLayoutAt.current ??= now;
		if (revealTimer.current) clearTimeout(revealTimer.current);
		revealTimer.current = setTimeout(
			() => {
				revealTimer.current = null;
				setShown(true);
				onLoadRef.current?.({ elapsedTimeInMs: Date.now() - now });
			},
			revealDelay({ now, firstLayoutAt: firstLayoutAt.current }),
		);
	}, []);
	useEffect(
		() => () => {
			if (revealTimer.current) clearTimeout(revealTimer.current);
		},
		[],
	);
	useImperativeHandle(ref, () => ({
		scrollToEnd: (options) => listRef.current?.scrollToEnd(options),
	}));

	const handleScroll = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			const { contentOffset, contentSize, layoutMeasurement } =
				event.nativeEvent;
			const distanceFromBottom =
				contentSize.height - layoutMeasurement.height - contentOffset.y;
			onAtBottomChange(distanceFromBottom < AT_BOTTOM_THRESHOLD);
			onScroll?.(event);
		},
		[onAtBottomChange, onScroll],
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
			onTouchStart?.(event);
		},
		[onTouchStart],
	);

	// Rows mount at estimated heights and grow as their markdown measures,
	// which maintainScrollAtEnd does not follow, so a thread that loads after
	// mount opened at its top. Follow that growth until the reader touches.
	const handleContentSizeChange = useCallback(
		(width: number, height: number) => {
			contentHeight.current = height;
			const dataGrew = data.current !== sizedData.current;
			sizedData.current = data.current;
			if (viewportHeight.current > 0) {
				// Scrolling a chat shorter than the list to its end overshoots for a frame.
				const fit = height <= viewportHeight.current;
				if (!fit && (!touched.current || (fitted.current && dataGrew)))
					listRef.current?.scrollToEnd({ animated: false });
				fitted.current = fit;
				setFits(fit);
			}
			if (!shown) scheduleReveal();
			onContentSizeChange?.(width, height);
		},
		[onContentSizeChange, shown, scheduleReveal],
	);

	const handleLoad = useCallback(() => {
		if (!shown) scheduleReveal();
	}, [shown, scheduleReveal]);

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
			style={[listProps.style, shown ? null : HIDDEN]}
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
