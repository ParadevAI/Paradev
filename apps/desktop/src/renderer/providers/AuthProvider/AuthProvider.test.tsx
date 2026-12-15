import { afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "lib/trpc/routers";
import { getAuthToken, getJwt, setAuthToken } from "renderer/lib/auth-client";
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
	expect(getAuthToken()).toBeNull();
	expect(getJwt()).toBeNull();
});
