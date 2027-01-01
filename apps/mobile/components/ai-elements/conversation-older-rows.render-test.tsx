import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { dirname, join } from "node:path";
import { mockNative, reactNative } from "@/lib/testing/mockNative";
import { nativeScroll } from "@/lib/testing/nativeScroll";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const phone = nativeScroll({ height: 800 });
Object.assign(globalThis, { nativeFabricUIManager: {} });
mockNative({
	"react-native": { ...reactNative, ...phone.reactNative },
	uniwind: {
		useResolveClassNames: () => ({}),
		withUniwind: () => () => null,
	},
});
// Bun resolves the list to its web build.
const list = dirname(require.resolve("@legendapp/list/react-native"));
mock.module("@legendapp/list/react-native", () =>
	require(join(list, "react-native.js")),
);
const { act, cleanup, render } = await import("@testing-library/react");
const { Conversation } = await import("./conversation");
afterEach(cleanup);

interface Row {
	id: string;
	height: number;
}

const KEEP_POSITION = { data: true, size: true };
const SHOWN: Row[] = Array.from({ length: 20 }, (_, index) => ({
	id: `shown ${index}`,
	height: 60 + (index % 5) * 30,
}));
const olderPage = (page: number, lastHeight: number): Row[] =>
	Array.from({ length: 20 }, (_, index) => ({
		id: `page ${page} row ${index}`,
		height: index === 19 ? lastHeight : 40 + (index % 4) * 90,
	}));

const conversation = (data: Row[], loadingOlder: boolean) => (
	<Conversation
		contentContainerStyle={{ paddingTop: 116 }}
		data={data}
		keyExtractor={({ id }) => id}
		ListHeaderComponent={<div data-height={48} />}
		loadingOlder={loadingOlder}
		maintainVisibleContentPosition={KEEP_POSITION}
		renderItem={({ item }) => <div data-height={item.height}>{item.id}</div>}
	/>
);

const settle = () =>
	act(async () => {
		for (let frame = 0; frame < 4; frame += 1)
			await new Promise(requestAnimationFrame);
	});
const scrollTo = (y: number) => act(async () => phone.scrollTo(y));

async function openAt(offset: number) {
	const view = render(conversation(SHOWN, false));
	await settle();
	for (let y = phone.offset(); y > offset; y -= 300)
		await scrollTo(Math.max(offset, y - 300));
	return async (data: Row[], loadingOlder: boolean) => {
		view.rerender(conversation(data, loadingOlder));
		await settle();
	};
}

test.each([
	["at the top", 0],
	["at the top, 60 pt down", 60],
	["below the first rows", 450],
])("text stays in place when an older page arrives, %s", async (_, offset) => {
	for (const lastHeight of [40, 250, 400]) {
		const show = await openAt(offset);
		await show(SHOWN, true);
		const before = phone.top("shown 4");
		expect(before).toBeNumber();
		await show([...olderPage(1, lastHeight), ...SHOWN], false);
		expect(phone.offset()).toBeGreaterThan(offset);
		expect(phone.top("shown 4")).toBeCloseTo(before ?? Number.NaN, 0);
		cleanup();
	}
});

test("text stays in place through pages that join the first row, and a scroll while one loads", async () => {
	const show = await openAt(200);
	await show(SHOWN, true);
	await scrollTo(80);
	await scrollTo(0);
	const before = phone.top("shown 4");
	const joined = (page: number) => [
		{ id: `joined ${page}`, height: 40 },
		...SHOWN.slice(1),
	];
	await show(joined(1), true);
	await show(joined(2), true);
	const first = [...olderPage(1, 40), ...joined(3)];
	await show(first, false);
	await show(first, true);
	await show([...olderPage(2, 250), ...first], false);
	expect(before).toBeNumber();
	expect(phone.top("shown 4")).toBeCloseTo(before ?? Number.NaN, 0);
});

test("a row tapped after the page arrived grows down from its top", async () => {
	const show = await openAt(0);
	await show(SHOWN, true);
	const page = olderPage(1, 40);
	await show([...page, ...SHOWN], false);
	const before = phone.top("shown 0");
	act(phone.touch);
	const [tapped, ...rest] = SHOWN;
	await show([...page, { id: tapped?.id ?? "", height: 260 }, ...rest], false);
	expect(before).toBeNumber();
	expect(phone.top("shown 0")).toBeCloseTo(before ?? Number.NaN, 0);
});
