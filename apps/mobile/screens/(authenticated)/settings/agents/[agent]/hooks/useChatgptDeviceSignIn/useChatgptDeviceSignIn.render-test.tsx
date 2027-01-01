import { afterAll, afterEach, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { useChatgptDeviceSignIn } = await import("./useChatgptDeviceSignIn");

afterEach(cleanup);

const code = (name: string) => ({
	handle: name,
	userCode: name,
	verificationUrl: "https://auth.openai.com/codex/device",
	intervalSeconds: 0,
});
const dropped = new Error("connection dropped");

function render(
	overrides: Partial<Parameters<typeof useChatgptDeviceSignIn>[0]>,
) {
	let connected = 0;
	const view = renderHook(() =>
		useChatgptDeviceSignIn({
			requestCode: () => Promise.resolve(code("ABCD-12345")),
			isApproved: () => new Promise<boolean>(() => {}),
			isAlreadySaved: () => Promise.resolve(false),
			isMissedCheck: (error) => error === dropped,
			describeError: (error) => (error as Error).message,
			onConnected: async () => {
				connected += 1;
			},
			...overrides,
		}),
	);
	return { view, connected: () => connected };
}

test("a dropped check keeps the code, and an approval connects once", async () => {
	const answers = [
		() => Promise.reject(dropped),
		() => Promise.resolve(false),
		() => Promise.resolve(true),
	];
	const { view, connected } = render({
		isApproved: () => answers.shift()?.() ?? Promise.resolve(true),
	});
	await act(() => view.result.current.start());
	expect(connected()).toBe(1);
	expect(view.result.current).toMatchObject({ code: null, failure: null });
});

test("an approval whose answer was lost still connects", async () => {
	const answers = [() => Promise.reject(dropped)];
	const { view, connected } = render({
		isApproved: () => answers.shift()?.() ?? Promise.resolve(false),
		isAlreadySaved: () => Promise.resolve(true),
	});
	await act(() => view.result.current.start());
	expect(connected()).toBe(1);
});

test("a code that cannot be requested can be asked for again", async () => {
	const answers = [
		() => Promise.reject(new Error("Could not reach the provider.")),
		() => Promise.resolve(code("SECOND")),
	];
	const { view } = render({
		requestCode: () => answers.shift()?.() ?? Promise.reject(dropped),
	});
	await act(() => view.result.current.start());
	expect(view.result.current).toMatchObject({
		starting: false,
		failure: "Could not reach the provider.",
	});
	await act(async () => void view.result.current.start());
	expect(view.result.current.code?.userCode).toBe("SECOND");
	expect(view.result.current.failure).toBeNull();
});

test("a double tap shows and polls only the last code", async () => {
	const names = ["FIRST", "SECOND"];
	const polled: string[] = [];
	const { view } = render({
		requestCode: () => Promise.resolve(code(names.shift() ?? "THIRD")),
		isApproved: (handle) => {
			polled.push(handle);
			return new Promise<boolean>(() => {});
		},
	});
	await act(async () => {
		void view.result.current.start();
		void view.result.current.start();
	});
	await waitFor(() => expect(polled).toEqual(["SECOND"]));
	expect(view.result.current.code?.userCode).toBe("SECOND");
});

test("an approval after the sheet closed does not connect", async () => {
	let approve: ((approved: boolean) => void) | undefined;
	const { view, connected } = render({
		isApproved: () =>
			new Promise<boolean>((resolve) => {
				approve = resolve;
			}),
	});
	let started = Promise.resolve();
	await act(async () => {
		started = view.result.current.start();
	});
	await waitFor(() => expect(approve).toBeDefined());
	view.unmount();
	approve?.(true);
	await started;
	expect(connected()).toBe(0);
});
