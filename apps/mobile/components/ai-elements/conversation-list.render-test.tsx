import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { type ReactNode, type Ref, useImperativeHandle, useRef } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const VIEWPORT = 700;
const ROW = 100;

const heights = new Map<string | null, number>();
const heightOf = (row: Element) => heights.get(row.textContent) ?? ROW;
const total = (rows: Element[]) =>
	rows.reduce((sum, row) => sum + heightOf(row), 0);

let viewport = VIEWPORT;
let scroller: HTMLDivElement;
let list: {
	onScroll: (event: object) => void;
	onContentSizeChange: () => void;
};

interface ScrollViewProps {
	children?: ReactNode;
	ref?: Ref<object>;
	onScroll: (event: object) => void;
	onContentSizeChange: () => void;
}

/** A browser scroller that stacks its rows: happy-dom lays nothing out. */
function ScrollView({ children, ref, ...handlers }: ScrollViewProps) {
	const node = useRef<HTMLDivElement>(null);
	list = handlers;
	useImperativeHandle(ref, () => ({
		getScrollableNode: () => node.current,
		scrollToEnd: () => {
			scroller.scrollTop = scroller.scrollHeight - VIEWPORT;
		},
	}));
	return (
		<div
			ref={(element) => {
				node.current = element;
				if (!element) return;
				scroller = element;
				Object.defineProperties(element, {
					clientHeight: { get: () => viewport, configurable: true },
					scrollHeight: {
						get: () => viewport && total([...element.querySelectorAll("p")]),
						configurable: true,
					},
				});
			}}
		>
			<div>{children}</div>
		</div>
	);
}

mockNative({ "react-native": { ScrollView } });
const { act, cleanup, render } = await import("@testing-library/react");
const { ConversationList } = await import("./conversation-list.web");

Object.defineProperty(HTMLElement.prototype, "offsetTop", {
	get(this: HTMLElement) {
		const siblings = [...(this.parentElement?.children ?? [])];
		return total(siblings.slice(0, siblings.indexOf(this)));
	},
});

const { supports } = CSS;

afterEach(() => {
	cleanup();
	viewport = VIEWPORT;
	heights.clear();
	CSS.supports = supports;
});

const messages = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, index) => `m${from + index}`);

function setup(data: string[]) {
	const onStartReached = mock();
	const conversation = (rows: string[]) => (
		<ConversationList
			data={rows}
			keyExtractor={(key) => key}
			onAtBottomChange={() => {}}
			onStartReached={onStartReached}
			renderItem={({ item }) => <p>{item}</p>}
		/>
	);
	const view = render(conversation(data));
	const layout = () => act(() => list.onContentSizeChange());
	layout();
	return {
		onStartReached,
		layout,
		show(rows: string[]) {
			view.rerender(conversation(rows));
			const scrollTop = scroller.scrollTop;
			layout();
			return scrollTop;
		},
		scrollTo(y: number) {
			scroller.scrollTop = y;
			act(() =>
				list.onScroll({
					nativeEvent: {
						contentOffset: { y },
						contentSize: { height: scroller.scrollHeight },
						layoutMeasurement: { height: VIEWPORT },
					},
				}),
			);
		},
	};
}

test("the web list asks for older rows once per reach of its top", () => {
	const { onStartReached, scrollTo } = setup(messages(21, 60));
	expect(onStartReached).not.toHaveBeenCalled();
	scrollTo(0);
	scrollTo(10);
	expect(onStartReached).toHaveBeenCalledTimes(1);
	scrollTo(2000);
	scrollTo(0);
	expect(onStartReached).toHaveBeenCalledTimes(2);
});

test("the web list keeps the row at its top in place when older rows arrive", () => {
	const { scrollTo, show } = setup(messages(21, 60));
	scrollTo(0);
	expect(show(messages(1, 60))).toBe(20 * ROW);
});

test("the web list moves by the older rows only when newer ones grow too", () => {
	const { scrollTo, show } = setup(messages(21, 60));
	scrollTo(0);
	heights.set("m60", 5 * ROW);
	expect(show(messages(1, 61))).toBe(20 * ROW);
});

test("the web list keeps its place when older rows give its first row a new key", () => {
	const { scrollTo, show } = setup(["activity:m21", ...messages(22, 60)]);
	scrollTo(0);
	expect(show([...messages(1, 9), "activity:m10", ...messages(22, 60)])).toBe(
		9 * ROW,
	);
});

test("the web list leaves the position alone where the browser anchors it", () => {
	CSS.supports = () => true;
	const { scrollTo, show } = setup(messages(21, 60));
	scrollTo(300);
	expect(show(messages(1, 60))).toBe(300);
});

test("the web list keeps asking while its content does not reach past the top", () => {
	const { onStartReached, show } = setup(messages(58, 60));
	expect(onStartReached).toHaveBeenCalledTimes(1);
	show(messages(55, 60));
	expect(onStartReached).toHaveBeenCalledTimes(2);
	show(messages(21, 60));
	expect(onStartReached).toHaveBeenCalledTimes(2);
});

test("the web list asks for nothing while a covering screen hides it", () => {
	const { layout, onStartReached } = setup(messages(21, 60));
	viewport = 0;
	scroller.scrollTop = 0;
	layout();
	expect(onStartReached).not.toHaveBeenCalled();
});
