import {
	type ReactNode,
	type Ref,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from "react";

type Style = Record<string, unknown> | null | undefined | false | Style[];
interface ViewProps {
	children?: ReactNode;
	style?: Style;
	ref?: Ref<unknown>;
}
interface ScrollProps extends ViewProps {
	contentContainerStyle?: Style;
	onScroll?: (event: object) => void;
	onLayout?: (event: object) => void;
	onTouchStart?: (event: object) => void;
	onContentSizeChange?: (width: number, height: number) => void;
}

const WIDTH = 402;
/** Where the list puts the view that it moves to correct the offset. */
const CORRECTION_VIEW_TOP = 1e6;

const flatten = (style: Style): Record<string, unknown> =>
	Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style || {};

const heightOf = (element: Element | null) =>
	Array.from(element?.querySelectorAll("[data-height]") ?? []).reduce(
		(sum, row) => sum + Number(row.getAttribute("data-height")),
		0,
	);

/**
 * A phone's scroll view for the native build of the list: rows have the height
 * their `data-height` says, and the offset follows the list's correction view.
 */
export function nativeScroll({ height }: { height: number }) {
	let offset = 0;
	let props: ScrollProps = {};
	let content: HTMLElement | null = null;

	const contentHeight = () => {
		const rows = content?.querySelector<HTMLElement>("[data-list-height]");
		const { paddingTop = 0 } = flatten(props.contentContainerStyle);
		return (
			Number(paddingTop) +
			Number(rows?.dataset.listHeight ?? 0) +
			Array.from(content?.children ?? [])
				.filter((child) => !child.contains(rows ?? null))
				.reduce((sum, child) => sum + heightOf(child), 0)
		);
	};
	const report = () =>
		props.onScroll?.({
			nativeEvent: {
				contentOffset: { x: 0, y: offset },
				contentSize: { width: WIDTH, height: contentHeight() },
				layoutMeasurement: { width: WIDTH, height },
			},
		});

	function View({ children, style, ref }: ViewProps) {
		const element = useRef<HTMLDivElement>(null);
		const { top, minHeight: listHeight } = flatten(style);
		useImperativeHandle(ref, () => ({
			measure: (done: (...frame: number[]) => void) =>
				done(0, 0, WIDTH, heightOf(element.current)),
		}));
		const correction = Number(top) > CORRECTION_VIEW_TOP ? Number(top) : null;
		const previous = useRef(correction);
		useLayoutEffect(() => {
			if (correction === null || previous.current === null) return;
			offset += correction - previous.current;
			previous.current = correction;
			queueMicrotask(report);
		}, [correction]);
		return (
			<div
				ref={element}
				data-top={typeof top === "number" ? top : undefined}
				data-list-height={
					typeof listHeight === "number" && listHeight > 0
						? listHeight
						: undefined
				}
			>
				{children}
			</div>
		);
	}

	function ScrollView({ ref, ...next }: ScrollProps) {
		const element = useRef<HTMLDivElement>(null);
		props = next;
		useImperativeHandle(ref, () => ({
			measure: (done: (...frame: number[]) => void) =>
				done(0, 0, WIDTH, height),
			scrollTo: ({ y }: { y: number }) => scrollTo(y),
		}));
		useLayoutEffect(() => {
			content = element.current;
			props.onLayout?.({
				nativeEvent: { layout: { x: 0, y: 0, width: WIDTH, height } },
			});
		}, []);
		return <div ref={element}>{next.children}</div>;
	}

	function scrollTo(y: number) {
		offset = Math.max(0, Math.min(y, contentHeight() - height));
		queueMicrotask(report);
	}

	class Value {
		constructor(public value: number) {}
		setValue(value: number) {
			this.value = value;
		}
	}

	return {
		scrollTo,
		touch: () => props.onTouchStart?.({}),
		offset: () => offset,
		/** Where the row that holds this text is on the screen. */
		top: (text: string) => {
			const row = Array.from(
				content?.querySelectorAll("[data-height]") ?? [],
			).find((element) => element.textContent === text);
			const container = row?.closest("[data-top]");
			const list = container?.closest("[data-list-height]");
			if (!container || !list || !content) return null;
			const { paddingTop = 0 } = flatten(props.contentContainerStyle);
			let above = Number(paddingTop);
			for (const child of content.children) {
				if (child.contains(list)) break;
				above += heightOf(child);
			}
			return above + Number(container.getAttribute("data-top")) - offset;
		},
		reactNative: {
			AccessibilityInfo: {
				addEventListener: () => ({ remove: () => {} }),
				isScreenReaderEnabled: async () => false,
			},
			Animated: { ScrollView, Value, View, event: () => () => {} },
			Dimensions: { get: () => ({ width: WIDTH, height }) },
			I18nManager: { isRTL: false },
			PixelRatio: { get: () => 3 },
			Platform: { OS: "ios", select: (c: { ios?: unknown }) => c.ios },
			RefreshControl: () => null,
			ScrollView,
			StyleSheet: { create: (styles: unknown) => styles, flatten },
			Text: View,
			View,
			unstable_batchedUpdates: (update: () => void) => update(),
		},
	};
}
