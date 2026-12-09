import { expect, test } from "bun:test";
import type { StreamSocket } from "@superset/chat/client";
import { deferredSocket } from "./deferredSocket";

function fakeSocket() {
	const socket = {
		onopen: null,
		onmessage: null,
		onclose: null,
		onerror: null,
		closed: false,
		close() {
			socket.closed = true;
		},
	} as StreamSocket & { closed: boolean };
	return socket;
}

test("dials with the token once it lands and passes the socket's events through", async () => {
	const ticket = Promise.withResolvers<string | null>();
	const dialed: (string | null)[] = [];
	const inner = fakeSocket();
	const socket = deferredSocket(ticket.promise, (token) => {
		dialed.push(token);
		return inner;
	});
	const frames: unknown[] = [];
	socket.onmessage = (event: { data: unknown }) => frames.push(event.data);

	await Promise.resolve();
	expect(dialed).toEqual([]);
	ticket.resolve("ticket");
	await ticket.promise;
	expect(dialed).toEqual(["ticket"]);
	(inner.onmessage as (event: { data: unknown }) => void)({ data: "frame" });
	expect(frames).toEqual(["frame"]);
	socket.close();
	expect(inner.closed).toBe(true);
});

test("a socket closed before its token lands never dials", async () => {
	const ticket = Promise.withResolvers<string | null>();
	let dials = 0;
	const socket = deferredSocket(ticket.promise, () => {
		dials++;
		return fakeSocket();
	});
	socket.close();
	ticket.resolve("ticket");
	await ticket.promise;
	expect(dials).toBe(0);
});

test("a socket that cannot dial, or whose dial throws, closes instead of hanging", async () => {
	let closes = 0;
	for (const dial of [
		() => null,
		() => {
			throw new Error("bad url");
		},
	]) {
		const socket = deferredSocket(Promise.resolve(null), dial);
		socket.onclose = () => closes++;
		await Bun.sleep(0);
	}
	expect(closes).toBe(2);
});
