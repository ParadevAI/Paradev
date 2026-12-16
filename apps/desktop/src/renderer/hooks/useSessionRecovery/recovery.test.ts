import { afterEach, expect, jest, mock, test } from "bun:test";
import type { auth } from "@superset/auth/server";
import { act, cleanup, renderHook } from "@testing-library/react";
import { customSessionClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { setAuthToken } from "renderer/lib/auth-client";
import {
	SESSION_RECOVERY_MAX_ATTEMPTS,
	SESSION_RECOVERY_MAX_DELAY_MS,
	useSessionRecoveryState,
} from "./useSessionRecovery";

let status = 401;
const read = mock(async () =>
	status === 200
		? Response.json({ user: { id: "B" }, session: { userId: "B" } })
		: Response.json({ message: "fixture" }, { status }),
);

afterEach(() => {
	cleanup();
	jest.runOnlyPendingTimers();
	setAuthToken(null);
	jest.useRealTimers();
});

async function advance(ms: number) {
	await act(async () => {
		jest.advanceTimersByTime(ms);
	});
}

async function focus() {
	await act(async () => {
		window.dispatchEvent(new Event("focus"));
	});
	await advance(0);
}

async function mount(code: number) {
	jest.useFakeTimers();
	setAuthToken("A");
	status = code;
	const client = createAuthClient({
		baseURL: "https://fixture.invalid",
		plugins: [customSessionClient<typeof auth>()],
		fetchOptions: { customFetchImpl: read },
	});
	const provider = renderHook(() => client.useSession());
	await advance(0);
	read.mockClear();
	const { result } = renderHook(() =>
		useSessionRecoveryState(client.useSession()),
	);
	await advance(0);
	return { result, provider: provider.result };
}

for (const code of [401, 403]) {
	test(`${code} stops automatic retries including focus`, async () => {
		const { result } = await mount(code);
		expect(result.current.isRecovering).toBe(false);
		await advance(25_000);
		await focus();
		expect(read).not.toHaveBeenCalled();
		expect(result.current.isRestoring).toBe(false);
	});

	test(`${code} still allows a new sign-in`, async () => {
		const { result, provider } = await mount(code);
		await act(async () => {
			setAuthToken("B");
			status = 200;
			await provider.current.refetch();
		});
		expect(read).toHaveBeenCalledTimes(1);
		expect(result.current.session?.user.id).toBe("B");
		expect(result.current.isRestoring).toBe(false);
	});
}

test("transient failures back off, pause at the cap and recover on focus", async () => {
	const { result } = await mount(503);
	expect(result.current.isRecovering).toBe(true);
	expect(result.current.isRestoring).toBe(true);
	for (let attempt = 1; attempt < SESSION_RECOVERY_MAX_ATTEMPTS; attempt++) {
		expect(read).toHaveBeenCalledTimes(attempt);
		await advance(SESSION_RECOVERY_MAX_DELAY_MS);
	}
	expect(read).toHaveBeenCalledTimes(SESSION_RECOVERY_MAX_ATTEMPTS);
	expect(jest.getTimerCount()).toBe(0);
	status = 200;
	await focus();
	expect(result.current.session?.user.id).toBe("B");
	expect(jest.getTimerCount()).toBe(0);
});

test("a retry that returns 401 stops, and a different token can recover", async () => {
	const { result, provider } = await mount(503);
	status = 401;
	await advance(25_000);
	expect(result.current.isRecovering).toBe(false);
	expect(jest.getTimerCount()).toBe(0);
	await act(async () => {
		setAuthToken("B");
		status = 503;
		await provider.current.refetch();
	});
	expect(result.current.isRecovering).toBe(true);
	status = 200;
	await advance(25_000);
	expect(result.current.session?.user.id).toBe("B");
	expect(jest.getTimerCount()).toBe(0);
});

test("going offline pauses retries until reconnect", async () => {
	const { result } = await mount(503);
	act(() => {
		window.dispatchEvent(new Event("offline"));
	});
	expect(result.current.isRecovering).toBe(false);
	expect(result.current.isRestoring).toBe(false);
	const reads = read.mock.calls.length;
	await advance(SESSION_RECOVERY_MAX_DELAY_MS);
	await focus();
	expect(read).toHaveBeenCalledTimes(reads);
	status = 200;
	await act(async () => {
		window.dispatchEvent(new Event("online"));
	});
	expect(result.current.session?.user.id).toBe("B");
});

test("rapid focus and visibility changes share one session read", async () => {
	const { result } = await mount(503);
	read.mockClear();
	status = 200;
	await act(async () => {
		window.dispatchEvent(new Event("focus"));
		document.dispatchEvent(new Event("visibilitychange"));
		window.dispatchEvent(new Event("focus"));
	});
	await advance(0);
	expect(read).toHaveBeenCalledTimes(1);
	expect(result.current.session?.user.id).toBe("B");
});

test("Better Auth visibility revalidation restarts a capped outage budget", async () => {
	await mount(503);
	for (let attempt = 1; attempt < SESSION_RECOVERY_MAX_ATTEMPTS; attempt++) {
		await advance(SESSION_RECOVERY_MAX_DELAY_MS);
	}
	read.mockClear();
	await act(async () => {
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await advance(0);
	expect(read).toHaveBeenCalledTimes(1);
	status = 200;
	await advance(25_000);
	expect(read).toHaveBeenCalledTimes(2);
});
