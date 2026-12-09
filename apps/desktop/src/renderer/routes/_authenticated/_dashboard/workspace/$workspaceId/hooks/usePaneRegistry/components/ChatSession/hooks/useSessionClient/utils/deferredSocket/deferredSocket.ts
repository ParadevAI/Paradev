import type { StreamSocket } from "@superset/chat/client";

/** A stream socket that dials once its token is known; until then it is still connecting. */
export function deferredSocket(
	token: Promise<string | null>,
	dial: (token: string | null) => StreamSocket,
): StreamSocket {
	let inner: StreamSocket | null = null;
	let closed = false;
	const socket: StreamSocket = {
		onopen: null,
		onmessage: null,
		onclose: null,
		onerror: null,
		close() {
			closed = true;
			inner?.close();
		},
	};
	void token.then((value) => {
		if (closed) return;
		inner = dial(value);
		inner.onopen = (...args) => socket.onopen?.(...args);
		inner.onmessage = (...args) => socket.onmessage?.(...args);
		inner.onclose = (...args) => socket.onclose?.(...args);
		inner.onerror = (...args) => socket.onerror?.(...args);
	});
	return socket;
}
