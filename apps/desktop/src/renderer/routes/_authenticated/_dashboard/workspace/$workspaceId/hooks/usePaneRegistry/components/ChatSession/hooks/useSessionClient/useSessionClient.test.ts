import { afterEach, expect, test } from "bun:test";
import {
	removeHostServiceSecret,
	setHostServiceSecret,
} from "renderer/lib/host-service-auth";
import { chatTransportFor } from "./useSessionClient";

const HOST_URL = "https://ws-1-4879.gate.example";
const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
	removeHostServiceSecret(HOST_URL);
});

test("chat queries skip the browser cache, so a 410 an asleep box once answered is never replayed", async () => {
	setHostServiceSecret(HOST_URL, "sandbox-token");
	const sent: (RequestInit | undefined)[] = [];
	globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
		sent.push(init);
		return Response.json([{ result: { data: { session: null } } }]);
	}) as typeof fetch;

	await chatTransportFor(HOST_URL).getSession({ sessionId: "session-1" });

	expect(sent.map((init) => init?.cache)).toEqual(["no-store"]);
});
