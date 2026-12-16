import { afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "lib/trpc/routers";
import {
	authClient,
	getAuthToken,
	getJwt,
	refreshJwt,
	setAuthToken,
} from "renderer/lib/auth-client";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { AuthProvider } from "./AuthProvider";

const originalFetch = globalThis.fetch;

afterEach(() => {
	cleanup();
	setAuthToken(null);
	globalThis.fetch = originalFetch;
});

test("sign-out supersedes a pending stored token read", async () => {
	globalThis.fetch = Object.assign(
		async (_input: unknown, init?: RequestInit) => {
			const signedIn = new Headers(init?.headers).has("Authorization");
			return Response.json(signedIn ? { token: "fixture-A" } : null);
		},
		{ preconnect: originalFetch.preconnect },
	);

	const signedOut = Promise.withResolvers<void>();
	const link: TRPCLink<AppRouter> = () => (call) =>
		observable((observer) => {
			if (call.op.path === "auth.getStoredToken") {
				void signedOut.promise.then(() => {
					observer.next({
						result: { data: { token: "session-A", expiresAt: "2099-01-01" } },
					});
					observer.complete();
				});
			}
			if (call.op.path === "auth.onTokenChanged") {
				observer.next({ result: { type: "data", data: null } });
				signedOut.resolve();
			}
		});
	await mountProvider(link);
	expect(getAuthToken()).toBeNull();
	expect(getJwt()).toBeNull();
});

async function mountProvider(link: TRPCLink<AppRouter>) {
	const queryClient = new QueryClient();
	const view = render(
		<QueryClientProvider client={queryClient}>
			<electronTrpc.Provider
				client={electronTrpc.createClient({ links: [link] })}
				queryClient={queryClient}
			>
				<AuthProvider>ready</AuthProvider>
			</electronTrpc.Provider>
		</QueryClientProvider>,
	);
	await view.findByText("ready");
}

test("Better Auth losing the session clears the relay even with a refresh pending", async () => {
	let status = 200;
	const started = Promise.withResolvers<void>();
	const held = Promise.withResolvers<Response>();
	let delayToken = false;
	globalThis.fetch = Object.assign(
		async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			if (String(input).includes("/token")) {
				if (delayToken) {
					started.resolve();
					return held.promise;
				}
				return Response.json({ token: "first" });
			}
			if (status !== 200)
				return Response.json({ message: "unavailable" }, { status });
			if (!new Headers(init?.headers).has("Authorization"))
				return Response.json(null);
			return Response.json(
				{ user: { id: "A" }, session: { userId: "A" } },
				{ headers: { "set-auth-jwt": "first" } },
			);
		},
		{ preconnect: originalFetch.preconnect },
	);
	await mountSavedSession();
	const { result } = renderHook(() => authClient.useSession());
	const read = () =>
		act(async () => {
			await result.current.refetch();
		});
	await read();
	expect(getJwt()).toBe("first");
	for (status of [503, 403]) {
		await read();
		expect(result.current.data?.user.id).toBe("A");
		expect(getJwt()).toBe("first");
	}
	delayToken = true;
	const refresh = refreshJwt();
	await started.promise;
	status = 200;
	globalThis.fetch = Object.assign(async () => Response.json(null), {
		preconnect: originalFetch.preconnect,
	});
	await read();
	held.resolve(Response.json({ token: "late" }));
	expect(result.current.data).toBeNull();
	expect(await refresh).toBeNull();
	expect(getJwt()).toBeNull();
});

test("a new session for the same user refreshes the relay without a JWT header", async () => {
	globalThis.fetch = Object.assign(
		async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			const id = new Headers(init?.headers).get("Authorization")?.split(" ")[1];
			if (!id) return Response.json(null);
			return Response.json(
				String(input).includes("/token")
					? { token: `relay-${id}` }
					: { user: { id: "same" }, session: { id, userId: "same" } },
			);
		},
		{ preconnect: originalFetch.preconnect },
	);
	await mountSavedSession();
	const { result } = renderHook(() => authClient.useSession());
	await act(async () => {
		await result.current.refetch();
	});
	expect(getJwt()).toBe("relay-first");
	await act(async () => {
		setAuthToken("next");
		await result.current.refetch();
	});
	expect(result.current.data?.session.id).toBe("next");
	expect(getJwt()).toBe("relay-next");
});

async function mountSavedSession() {
	await mountProvider(
		() => (call) =>
			observable((observer) => {
				if (call.op.path === "auth.getStoredToken") {
					observer.next({
						result: { data: { token: "first", expiresAt: "2099-01-01" } },
					});
					observer.complete();
				}
			}),
	);
}

test("a saved bearer with no Better Auth session skips the token endpoint", async () => {
	let tokenRequests = 0;
	globalThis.fetch = Object.assign(
		async (input: Parameters<typeof fetch>[0]) => {
			if (String(input).includes("/token")) tokenRequests++;
			return Response.json(null);
		},
		{ preconnect: originalFetch.preconnect },
	);
	await mountSavedSession();
	expect(getJwt()).toBeNull();
	expect(tokenRequests).toBe(0);
});

for (const replacement of [null, "new"])
	test(`a failed read after changing the token to ${replacement} forgets the previous user`, async () => {
		let notifyTokenChange: () => void = () => {
			throw new Error("missing subscription");
		};
		globalThis.fetch = Object.assign(
			async (_: unknown, init?: RequestInit) => {
				if (new Headers(init?.headers).get("Authorization") !== "Bearer first")
					return Response.json({ message: "unavailable" }, { status: 503 });
				return Response.json(
					{ user: { id: "A" }, session: { id: "a", userId: "A" } },
					{ headers: { "set-auth-jwt": "first" } },
				);
			},
			{ preconnect: originalFetch.preconnect },
		);
		await mountProvider(
			() => (call) =>
				observable((observer) => {
					if (call.op.path === "auth.getStoredToken") {
						observer.next({
							result: { data: { token: "first", expiresAt: "2099-01-01" } },
						});
						observer.complete();
					}
					if (call.op.path === "auth.onTokenChanged")
						notifyTokenChange = () =>
							observer.next({
								result: {
									type: "data",
									data: replacement
										? { token: replacement, expiresAt: "2099-01-01" }
										: null,
								},
							});
				}),
		);
		const { result } = renderHook(() => authClient.useSession());
		await act(async () => {
			await result.current.refetch();
		});
		expect(result.current.data?.user.id).toBe("A");
		await act(async () => {
			notifyTokenChange();
		});
		expect(result.current.error?.status).toBe(503);
		expect(result.current.data).toBeNull();
		expect(getJwt()).toBeNull();
	});

test("a cookie session change without a JWT header cannot reuse the previous relay", async () => {
	let id = "one";
	globalThis.fetch = Object.assign(
		async (input: Parameters<typeof fetch>[0]) =>
			Response.json(
				String(input).includes("/token")
					? { token: id }
					: { user: { id }, session: { id, userId: id } },
			),
		{ preconnect: originalFetch.preconnect },
	);
	await mountProvider(
		() => (call) =>
			observable((observer) => {
				if (call.op.path === "auth.getStoredToken") {
					observer.next({ result: { data: null } });
					observer.complete();
				}
			}),
	);
	const { result } = renderHook(() => authClient.useSession());
	await act(async () => {
		await result.current.refetch();
	});
	expect(getJwt()).toBe("one");
	id = "two";
	await act(async () => {
		await result.current.refetch();
	});
	expect(result.current.data?.user.id).toBe("two");
	expect(getJwt()).toBe("two");
});
