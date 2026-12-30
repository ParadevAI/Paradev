import { expect, test } from "bun:test";
import type { SessionClient } from "@superset/chat/client";
import { withSeedAttempts } from "./withSeedAttempts";

function counted(outline: () => Promise<{ ok: boolean }>) {
	let attempts = 0;
	const client = withSeedAttempts(
		{
			getOutline: outline,
			getSession: async () => ({ session: null }),
			subscribe: () => ({ close: () => {}, cursor: () => null }),
		} as unknown as SessionClient,
		() => {
			attempts += 1;
		},
	);
	return {
		client,
		attempts: () => attempts,
		subscribe: () => client.subscribe({ onEnvelope: () => {} }),
	};
}

test("a load over HTTP is one try, with its stream and its fallback read", async () => {
	const outlined = counted(async () => ({ ok: true }));
	await outlined.client.getOutline();
	outlined.subscribe();
	expect(outlined.attempts()).toBe(1);

	const olderHost = counted(async () => ({ ok: false }));
	await olderHost.client.getOutline();
	await olderHost.client.getSession();
	olderHost.subscribe();
	expect(olderHost.attempts()).toBe(1);
});

test("a stream from the cached cursor is a try of its own, also after a failed read", async () => {
	const { client, attempts, subscribe } = counted(() =>
		Promise.reject(new Error("offline")),
	);
	subscribe();
	expect(attempts()).toBe(1);
	await client.getOutline().catch(() => {});
	subscribe();
	expect(attempts()).toBe(3);
});
