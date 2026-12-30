import {
	type ComponentType,
	createElement,
	Fragment,
	isValidElement,
	type ReactElement,
	useCallback,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from "react";
import {
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	ScrollView,
	type ScrollViewInstance,
} from "react-native";
import type { ConversationListComponent } from "./conversation-list.types";

const AT_BOTTOM_THRESHOLD = 48;
const START_REACHED_VIEWPORTS = 0.5;

function slot(component: ComponentType | ReactElement | null | undefined) {
	if (!component) return null;
	return isValidElement(component) ? component : createElement(component);
}

function scrollNode(list: ScrollViewInstance | null): HTMLElement | null {
	return (list?.getScrollableNode() ?? null) as HTMLElement | null;
}

/** No browser anchors at the very top, and one without `overflow-anchor` never does. */
function browserAnchors(node: HTMLElement): boolean {
	return node.scrollTop > 0 && CSS.supports("overflow-anchor", "auto");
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
	const contentHeight = useRef(0);
	const firstKey = data[0] && keyExtractor?.(data[0], 0);
	const lastFirstKey = useRef(firstKey);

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
	}));

	const reportStart = useCallback(() => {
		const node = scrollNode(scrollRef.current);
		if (!node?.clientHeight) return;
		const wasAtStart = atStart.current;
		atStart.current =
			node.scrollTop <= node.clientHeight * START_REACHED_VIEWPORTS;
		if (atStart.current && !wasAtStart)
			onStartReached?.({ distanceFromStart: node.scrollTop });
	}, [onStartReached]);

	useLayoutEffect(() => {
		const previous = lastFirstKey.current;
		lastFirstKey.current = firstKey;
		const node = scrollNode(scrollRef.current);
		if (!node || previous === undefined || previous === firstKey) return;
		if (!data.some((item, index) => keyExtractor?.(item, index) === previous))
			return;
		if (browserAnchors(node)) return;
		node.scrollTop += node.scrollHeight - contentHeight.current;
	}, [data, firstKey, keyExtractor]);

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
		contentHeight.current = scrollNode(scrollRef.current)?.scrollHeight ?? 0;
		atStart.current = false;
		reportStart();
	}, [followContent, reportStart]);

	return (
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
	);
};
