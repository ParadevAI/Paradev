import { afterEach, describe, expect, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render } = await import("@testing-library/react");
const { TitleBarSlotsProvider } = await import(
	"../../providers/TitleBarSlotsProvider"
);
const { RoundedClip } = await import("../RoundedClip");
const { ContentCard } = await import("./ContentCard");
const { useBareContentCard } = await import("./hooks/useBareContentCard");

afterEach(cleanup);

function isRoundedClip(element: Element): boolean {
	const classes = element.classList;
	return (
		classes.contains("overflow-hidden") &&
		[...classes].some((name) => name.startsWith("rounded"))
	);
}

function roundedClipsAround(element: Element): number {
	let count = 0;
	for (let node = element.parentElement; node; node = node.parentElement) {
		if (isRoundedClip(node)) count++;
	}
	return count;
}

function BareScreen() {
	useBareContentCard();
	return (
		<RoundedClip squareLeft={false} radiusClassName="rounded-[9px]">
			<div data-testid="screen" />
		</RoundedClip>
	);
}

describe("ContentCard", () => {
	test("rounds its clip around a screen that draws no cards", () => {
		const { getByTestId } = render(
			<TitleBarSlotsProvider>
				<ContentCard joinsSidebar={false}>
					<div data-testid="screen" />
				</ContentCard>
			</TitleBarSlotsProvider>,
		);

		expect(roundedClipsAround(getByTestId("screen"))).toBe(1);
	});

	test("does not nest a rounded clip around a bare screen's own rounded card", () => {
		const { getByTestId } = render(
			<TitleBarSlotsProvider>
				<ContentCard joinsSidebar>
					<BareScreen />
				</ContentCard>
			</TitleBarSlotsProvider>,
		);

		expect(roundedClipsAround(getByTestId("screen"))).toBe(1);
	});
});
