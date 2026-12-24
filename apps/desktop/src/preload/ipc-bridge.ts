import {
	DEEP_LINK_NAVIGATE_CHANNEL,
	DEEP_LINK_READY_CHANNEL,
} from "shared/deep-link-ipc";

const SEND_CHANNELS: ReadonlySet<string> = new Set([DEEP_LINK_READY_CHANNEL]);
const LISTEN_CHANNELS: ReadonlySet<string> = new Set([
	DEEP_LINK_NAVIGATE_CHANNEL,
]);

export type RendererSendChannel = typeof DEEP_LINK_READY_CHANNEL;
export type RendererListenChannel = typeof DEEP_LINK_NAVIGATE_CHANNEL;

type Listener = (route: string) => void;

type IpcRendererLike = {
	send: (channel: string, ...args: unknown[]) => void;
	on: (
		channel: string,
		listener: (event: unknown, ...args: unknown[]) => void,
	) => unknown;
	removeListener: (
		channel: string,
		listener: (event: unknown, ...args: unknown[]) => void,
	) => unknown;
};

function assertAllowed(allowed: ReadonlySet<string>, channel: unknown): void {
	if (typeof channel !== "string" || !allowed.has(channel)) {
		throw new Error(`IPC channel not allowed: ${String(channel)}`);
	}
}

/**
 * The low-level IPC the renderer gets besides tRPC, limited to the channels it
 * uses. The listener never receives the IPC event object.
 */
export function createIpcBridge(ipcRenderer: IpcRendererLike) {
	const wrapped = new Map<
		string,
		Map<Listener, (event: unknown, ...args: unknown[]) => void>
	>();

	return {
		send: (channel: RendererSendChannel, ...args: unknown[]): void => {
			assertAllowed(SEND_CHANNELS, channel);
			ipcRenderer.send(channel, ...args);
		},
		on: (channel: RendererListenChannel, listener: Listener): void => {
			assertAllowed(LISTEN_CHANNELS, channel);
			const byListener = wrapped.get(channel) ?? new Map();
			wrapped.set(channel, byListener);
			if (byListener.has(listener)) return;
			const wrapper = (_event: unknown, route: unknown) => {
				if (typeof route === "string") listener(route);
			};
			byListener.set(listener, wrapper);
			ipcRenderer.on(channel, wrapper);
		},
		off: (channel: RendererListenChannel, listener: Listener): void => {
			assertAllowed(LISTEN_CHANNELS, channel);
			const wrapper = wrapped.get(channel)?.get(listener);
			if (!wrapper) return;
			ipcRenderer.removeListener(channel, wrapper);
			wrapped.get(channel)?.delete(listener);
		},
	};
}
