import { expect, test } from "bun:test";
import type { SessionClient } from "@superset/chat/client";
import { warmOutline, withWarmOutline } from "./warmOutlines";

type Outline = Awaited<ReturnType<SessionClient["getOutline"]>>;

const loaded: Outline = {
	ok: true,
	outline: { session: null, turns: [], items: [], cursor: null },
};

function client(sessionId: string, answer: Promise<Outline>) {
	const reads = { count: 0 };
	const session = {
		sessionId,
		getItems: async () => {
			throw new Error("offline");
		},
		getOutline: () => {
			reads.count += 1;
			return answer;
		},
	} as unknown as SessionClient;
	return { session, reads };
}

test("a screen that mounts during the warm-up joins its read, once", async () => {
	const warm = client("s1", Promise.resolve(loaded));
	const screen = client("s1", Promise.resolve(loaded));
	const warming = warmOutline(warm.session);
	const opened = withWarmOutline(screen.session);

	expect(await opened.getOutline()).toBe(loaded);
	expect(screen.reads.count).toBe(0);
	await opened.getOutline();
	expect(screen.reads.count).toBe(1);
	await warming;
	expect(warm.reads.count).toBe(1);
});

test("a screen reads for itself when the warm-up it joined fails", async () => {
	const warm = client("s2", Promise.reject(new Error("offline")));
	const screen = client("s2", Promise.resolve(loaded));
	const warming = warmOutline(warm.session);

	expect(await withWarmOutline(screen.session).getOutline()).toBe(loaded);
	await warming;
});
