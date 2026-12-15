import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { forgetSignedOutAccount } from "../providers/AuthProvider/utils/forgetSignedOutAccount";
import {
	authClient,
	ensureFreshJwt,
	getAuthToken,
	getJwt,
	refetchSessionAndJwt,
	refreshJwt,
	setAuthToken,
	setJwt,
} from "./auth-client";

const originalFetch = globalThis.fetch;
const ipc = (
	globalThis as typeof globalThis & {
		electronTRPC: { sendMessage: (message: unknown) => void };
	}
).electronTRPC;

afterEach(() => {
	globalThis.fetch = originalFetch;
	setAuthToken(null);
});

function holdResponse() {
	const sent = Promise.withResolvers<RequestInit | undefined>();
	const response = Promise.withResolvers<Response>();
	const send = mock(
		(_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			sent.resolve(init);
			return response.promise;
		},
	);
	globalThis.fetch = Object.assign(send, {
		preconnect: originalFetch.preconnect,
	});
	return { sent: sent.promise, reply: response.resolve, send };
}

function sessionResponse(jwt: string) {
	return Response.json(
		{ user: { id: "A" }, session: { userId: "A" } },
		{ headers: { "set-auth-jwt": jwt } },
	);
}

for (const next of [null, "B", "A"]) {
	test(`late get-session after sign-out preserves ${next ? `new session ${next}` : "signed-out state"}`, async () => {
		setAuthToken("session-A");
		setJwt("original");
		const pending = holdResponse();
		const request = authClient.getSession();
		await pending.sent;

		forgetSignedOutAccount(new QueryClient());
		if (next) {
			setAuthToken(`session-${next}`);
			setJwt("replacement");
		}
		const expected = next ? "replacement" : null;
		expect(getJwt()).toBe(expected);
		const handoff = spyOn(ipc, "sendMessage");
		try {
			pending.reply(sessionResponse("late"));
			await request;
			expect(getJwt()).toBe(expected);
			expect(getAuthToken()).toBe(next ? `session-${next}` : null);
			expect(handoff).not.toHaveBeenCalled();
		} finally {
			handoff.mockRestore();
		}
	});
}

test("a same-session response rotates the relay JWT and returns the session", async () => {
	setAuthToken("session-A");
	setJwt("original");
	const pending = holdResponse();
	const request = authClient.getSession({
		fetchOptions: { headers: { "X-Test": "preserved" } },
	});
	const init = await pending.sent;
	const headers = new Headers(init?.headers);
	expect(headers.get("Authorization")).toBe("Bearer session-A");
	expect(headers.get("X-Test")).toBe("preserved");
	expect(init?.credentials).toBe("include");
	setAuthToken("session-A");
	pending.reply(sessionResponse("rotated"));
	expect((await request).data?.user.id).toBe("A");
	expect(getJwt()).toBe("rotated");
});

test("a cookie session can refresh without a bearer", async () => {
	setAuthToken(null);
	const pending = holdResponse();
	const request = authClient.getSession();
	const init = await pending.sent;
	expect(new Headers(init?.headers).has("Authorization")).toBe(false);
	expect(init?.credentials).toBe("include");
	pending.reply(sessionResponse("rotated"));
	await request;
	expect(getJwt()).toBe("rotated");
});

test("a periodic refresh cannot replace another session's JWT", async () => {
	setAuthToken("session-A");
	setJwt("original");
	const pending = holdResponse();
	const refresh = refreshJwt();
	await pending.sent;
	setAuthToken("session-B");
	expect(getJwt()).toBeNull();
	setJwt("replacement");
	pending.reply(Response.json({ token: "late" }));
	expect(await refresh).toBeNull();
	expect(getJwt()).toBe("replacement");
});

test("hydration stops before requesting a JWT if the session changed", async () => {
	setAuthToken("session-A");
	const pending = holdResponse();
	const hydration = refetchSessionAndJwt(async () => {
		await authClient.getSession();
	});
	await pending.sent;
	setAuthToken(null);
	setAuthToken("session-A");
	pending.reply(sessionResponse("late"));
	await hydration;
	expect(pending.send).toHaveBeenCalledTimes(1);
	expect(getJwt()).toBeNull();
});

test("a new session starts its own refresh and keeps it when the old one settles", async () => {
	setAuthToken("session-A");
	const first = holdResponse();
	const refreshA = ensureFreshJwt();
	await first.sent;

	setAuthToken("session-B");
	const second = holdResponse();
	const refreshB = ensureFreshJwt();
	first.reply(Response.json({ token: "late" }));
	expect(await refreshA).toBeNull();
	const concurrent = ensureFreshJwt();
	second.reply(Response.json({ token: "current" }));
	expect(await refreshB).toBe("current");
	expect(await concurrent).toBe("current");
	expect(second.send).toHaveBeenCalledTimes(1);
	expect(getJwt()).toBe("current");
});

test("failed refresh cooldown applies only to the session that failed", async () => {
	setAuthToken("session-A");
	const failed = holdResponse();
	failed.reply(Response.json({}, { status: 503 }));
	expect(await ensureFreshJwt()).toBeNull();
	expect(await ensureFreshJwt()).toBeNull();
	expect(failed.send).toHaveBeenCalledTimes(1);

	setAuthToken("session-B");
	const next = holdResponse();
	next.reply(Response.json({ token: "current" }));
	expect(await ensureFreshJwt()).toBe("current");
});

test("a successful session header takes precedence over a pending token refresh", async () => {
	setAuthToken("session-A");
	const pending = holdResponse();
	const refresh = refreshJwt();
	await pending.sent;
	const current = holdResponse();
	current.reply(sessionResponse("rotated"));
	await authClient.getSession();
	pending.reply(Response.json({ token: "older" }));
	expect(await refresh).toBe("rotated");
	expect(getJwt()).toBe("rotated");
});
