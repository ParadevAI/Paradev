import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import { initI18n } from "@superset/i18n";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
initI18n();
afterAll(unregisterDom);

const route = { pathname: "/workspace/1", params: { id: "1" } };
const header: Record<string, unknown> = {};
const opened: string[] = [];
const reported: unknown[] = [];

mockNative({
	"@sentry/react-native": {
		captureException: (error: unknown) => reported.push(error),
	},
	"expo-router": {
		Stack: {
			Screen: ({ options }: { options: object }) => {
				Object.assign(header, options);
				return null;
			},
		},
		useLocalSearchParams: () => route.params,
		usePathname: () => route.pathname,
		useRouter: () => ({ dismissTo: (href: string) => opened.push(href) }),
	},
});
mock.module("expo-router/build/views/Splash", () => ({ hideAsync: () => {} }));
Object.assign(globalThis, { __DEV__: false });

const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { Try } = await import("expo-router/build/views/Try");
const { ScreenErrorFallback } = await import("./ScreenErrorFallback");

let failure: Error | null = null;
function Screen() {
	if (failure) throw failure;
	return "Transcript";
}
const screen = () => (
	<Try catch={ScreenErrorFallback}>
		<Screen />
	</Try>
);

beforeEach(() => {
	failure = new Error("bad row");
	route.pathname = "/workspace/1";
	route.params = { id: "1" };
	opened.length = 0;
	reported.length = 0;
});
afterEach(cleanup);

test("a screen that throws shows the fallback and reports the error itself", () => {
	const view = render(screen());
	view.getByText("Something went wrong");
	expect(reported).toEqual([failure]);
});

test("Try again shows the fallback once more while the cause is there, then the screen", () => {
	const view = render(screen());
	fireEvent.click(view.getByRole("button", { name: "Try again" }));
	view.getByText("Something went wrong");
	failure = null;
	fireEvent.click(view.getByRole("button", { name: "Try again" }));
	view.getByText("Transcript");
});

test("opening another workspace in the same screen clears the error", () => {
	const view = render(screen());
	failure = null;
	view.rerender(screen());
	view.getByText("Something went wrong");
	route.params = { id: "2" };
	view.rerender(screen());
	view.getByText("Transcript");
});

test("Back returns when the failed screen had hidden it", () => {
	Object.assign(header, { headerBackVisible: false, gestureEnabled: false });
	render(screen());
	expect(header).toEqual({
		headerBackVisible: undefined,
		gestureEnabled: undefined,
	});
});

test("Go home is offered everywhere but on Home", () => {
	const view = render(screen());
	fireEvent.click(view.getByRole("button", { name: "Go home" }));
	expect(opened).toEqual(["/(authenticated)/(home)"]);
	route.pathname = "/";
	view.rerender(screen());
	expect(view.queryByRole("button", { name: "Go home" })).toBeNull();
});
