import type { StreamSocket } from "@superset/chat/client";

export function deferredSocket(
	token: Promise<string | null>,
	dial: (token: string | null) => StreamSocket | null,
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
	const fail = () => {
		if (!closed) socket.onclose?.();
	};
	token
		.then((value) => {
			if (closed) return;
			inner = dial(value);
			if (!inner) return fail();
			inner.onopen = (...args) => socket.onopen?.(...args);
			inner.onmessage = (...args) => socket.onmessage?.(...args);
			inner.onclose = (...args) => socket.onclose?.(...args);
			inner.onerror = (...args) => socket.onerror?.(...args);
		})
		.catch(fail);
	return socket;
}
