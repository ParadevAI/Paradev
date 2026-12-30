import { afterAll, afterEach, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { AgentCredential } from "@/screens/(authenticated)/hooks/useAgentCredentials";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { useAccountSignIn } = await import("./useAccountSignIn");

afterEach(cleanup);

const SAVED_AT = new Date(Date.UTC(2030, 0, 15));
const apiKey: AgentCredential = {
	agent: "claude",
	kind: "api_key",
	provider: null,
	baseUrl: null,
	accountLabel: null,
	lastValidatedAt: SAVED_AT,
	updatedAt: SAVED_AT,
};
const subscription: AgentCredential = { ...apiKey, kind: "subscription" };

function render(
	overrides: Partial<Parameters<typeof useAccountSignIn>[0]> = {},
) {
	const calls = { applied: 0 };
	const client = new QueryClient();
	const view = renderHook(
		() =>
			useAccountSignIn({
				agentId: "claude",
				workspaceId: undefined,
				current: undefined,
				saveCredential: () => Promise.resolve(),
				reread: () => Promise.resolve([apiKey]),
				applySignIn: () => Promise.resolve(),
				describeError: (error) => (error as Error).message,
				onApplied: () => {
					calls.applied += 1;
				},
				...overrides,
			}),
		{
			wrapper: ({ children }: { children: ReactNode }) => (
				<QueryClientProvider client={client}>{children}</QueryClientProvider>
			),
		},
	);
	return { view, calls };
}

test("a refused key keeps the form open with the reason, and switching the method clears it", async () => {
	const { view } = render({
		saveCredential: () => Promise.reject(new Error("rejected this key")),
	});
	await act(() => view.result.current.save("api_key", "sk"));
	expect(view.result.current).toMatchObject({
		signingIn: true,
		saving: false,
		error: "rejected this key",
	});
	act(() => view.result.current.switchMethod());
	expect(view.result.current).toMatchObject({ withApiKey: true, error: null });
});

test("two submits in one frame save once", async () => {
	let saves = 0;
	const { view } = render({
		saveCredential: () => {
			saves += 1;
			return Promise.resolve();
		},
	});
	await act(async () => {
		await Promise.all([
			view.result.current.save("api_key", "sk"),
			view.result.current.save("api_key", "sk"),
		]);
	});
	expect(saves).toBe(1);
});

test("a change to another kind offers the restart, and a new key does not", async () => {
	const changed = render({ current: subscription });
	await act(() => changed.view.result.current.save("api_key", "sk"));
	expect(changed.view.result.current).toMatchObject({
		signingIn: false,
		offersRestart: true,
	});

	const renewed = render({ current: apiKey });
	await act(() => renewed.view.result.current.save("api_key", "sk"));
	expect(renewed.view.result.current.offersRestart).toBe(false);
});

test("the restart offer stays until agents have it, and a later change asks again", async () => {
	const accounts = { current: apiKey };
	const saved = [subscription, subscription, apiKey];
	const { view } = render({
		get current() {
			return accounts.current;
		},
		reread: () => {
			accounts.current = saved.shift() ?? apiKey;
			return Promise.resolve([accounts.current]);
		},
	});
	const save = () => view.result.current.save("api_key", "sk");
	await act(save);
	await act(save);
	expect(view.result.current.offersRestart).toBe(true);

	act(() => view.result.current.restarted("box"));
	expect(view.result.current.restartedIds.has("box")).toBe(true);
	await act(save);
	expect(view.result.current.restartedIds.size).toBe(0);
});

test("a change that could not be read back still offers the restart", async () => {
	const { view } = render({
		current: subscription,
		reread: () => Promise.resolve(undefined),
	});
	await act(() => view.result.current.save("api_key", "sk"));
	expect(view.result.current.offersRestart).toBe(true);
});

test("from a chat, the sheet closes only after the workspace has the sign-in", async () => {
	const answers = [
		() => Promise.reject(new Error("box unreachable")),
		() => Promise.resolve(),
	];
	const { view, calls } = render({
		workspaceId: "box",
		applySignIn: () => answers.shift()?.() ?? Promise.resolve(),
	});
	await act(() => view.result.current.save("api_key", "sk"));
	await waitFor(() => expect(view.result.current.applyStatus).toBe("error"));
	expect(calls.applied).toBe(0);

	act(() => view.result.current.apply());
	await waitFor(() => expect(calls.applied).toBe(1));
});

test("a sheet closed while it saves still updates the workspace, and does not go back again", async () => {
	let finishSave = () => {};
	const updated: string[] = [];
	const { view, calls } = render({
		workspaceId: "box",
		saveCredential: () =>
			new Promise<void>((resolve) => {
				finishSave = resolve;
			}),
		applySignIn: async (id) => void updated.push(id),
	});
	let saved = Promise.resolve();
	act(() => {
		saved = view.result.current.save("api_key", "sk");
	});
	view.unmount();
	finishSave();
	await saved;
	await waitFor(() => expect(updated).toEqual(["box"]));
	await new Promise((resolve) => setTimeout(resolve, 5));
	expect(calls.applied).toBe(0);
});
