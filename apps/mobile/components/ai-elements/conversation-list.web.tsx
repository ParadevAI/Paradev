import {
	type ComponentType,
	createElement,
	Fragment,
	isValidElement,
	type ReactElement,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
} from "react";
import {
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	ScrollView,
	type ScrollViewInstance,
} from "react-native";
import type { ConversationListComponent } from "./conversation-list.types";
import { PrependAnchor } from "./conversation-list-prepend-anchor";

const AT_BOTTOM_THRESHOLD = 48;
const START_REACHED_VIEWPORTS = 0.5;

function slot(component: ComponentType | ReactElement | null | undefined) {
	if (!component) return null;
	return isValidElement(component) ? component : createElement(component);
}

function scrollNode(list: ScrollViewInstance | null): HTMLElement | null {
	return (list?.getScrollableNode() ?? null) as HTMLElement | null;
}

/**
 * Every row stays in the DOM, so the browser anchors the scroll position and
 * streamed text re-renders. Any scroll up releases the pin; reaching the
 * bottom again restores it.
 */
export const ConversationList: ConversationListComponent = ({
	ref,
	data,
	renderItem,
	keyExtractor,
	ListHeaderComponent,
	ListFooterComponent,
	contentContainerStyle,
	keyboardDismissMode,
	onAtBottomChange,
	onScroll,
	onLoad,
	onStartReached,
}) => {
	const scrollRef = useRef<ScrollViewInstance>(null);
	useEffect(() => onLoad?.({ elapsedTimeInMs: 0 }), [onLoad]);
	const pinned = useRef(true);
	const lastOffset = useRef(0);
	const atStart = useRef(false);
	const scroller = useCallback(() => scrollNode(scrollRef.current), []);

	const setPinned = useCallback(
		(next: boolean) => {
			if (pinned.current === next) return;
			pinned.current = next;
			onAtBottomChange(next);
		},
		[onAtBottomChange],
	);

	useImperativeHandle(ref, () => ({
		scrollToEnd: (options) => {
			setPinned(true);
			scrollRef.current?.scrollToEnd(options);
		},
		reveal: ({ index }) => {
			const rows = scroller()?.firstElementChild?.children;
			const afterRows = ListFooterComponent ? 1 : 0;
			rows?.[rows.length - afterRows - data.length + index]?.scrollIntoView({
				block: "center",
			});
		},
	}));

	const reportStart = useCallback(() => {
		const node = scroller();
		if (!node?.clientHeight) return;
		const wasAtStart = atStart.current;
		atStart.current =
			node.scrollTop <= node.clientHeight * START_REACHED_VIEWPORTS;
		if (atStart.current && !wasAtStart)
			onStartReached?.({ distanceFromStart: node.scrollTop });
	}, [scroller, onStartReached]);

	const handleScroll = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			const { contentOffset, contentSize, layoutMeasurement } =
				event.nativeEvent;
			const distanceFromBottom =
				contentSize.height - layoutMeasurement.height - contentOffset.y;
			const scrolledUp =
				contentOffset.y < lastOffset.current - 1 && distanceFromBottom > 1;
			lastOffset.current = contentOffset.y;
			setPinned(!scrolledUp && distanceFromBottom < AT_BOTTOM_THRESHOLD);
			reportStart();
			onScroll?.(event);
		},
		[setPinned, reportStart, onScroll],
	);

	const followContent = useCallback(() => {
		if (pinned.current) scrollRef.current?.scrollToEnd({ animated: false });
	}, []);

	const handleContentSizeChange = useCallback(() => {
		followContent();
		atStart.current = false;
		reportStart();
	}, [followContent, reportStart]);

	return (
		<>
			<ScrollView
				ref={scrollRef}
				contentContainerStyle={contentContainerStyle}
				keyboardDismissMode={keyboardDismissMode}
				keyboardShouldPersistTaps="handled"
				onContentSizeChange={handleContentSizeChange}
				onLayout={followContent}
				onScroll={handleScroll}
				scrollEventThrottle={16}
			>
				{slot(ListHeaderComponent)}
				{data.map((item, index) => (
					<Fragment key={keyExtractor?.(item, index) ?? index}>
						{renderItem?.({
							item,
							index,
							data,
							extraData: undefined,
							type: undefined,
						})}
					</Fragment>
				))}
				{slot(ListFooterComponent)}
			</ScrollView>
			<PrependAnchor
				keys={data.map((item, index) => keyExtractor?.(item, index))}
				scroller={scroller}
			/>
		</>
	);
};
