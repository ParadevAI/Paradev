import { BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { getEntry } from "main/lib/window-registry/window-registry";

/**
 * Per-call tRPC context for Electron IPC.
 *
 * `senderWindow` is the BrowserWindow that made the call, resolved from the IPC
 * event's sender WebContents. This is what lets window-scoped procedures (e.g.
 * the per-window active organization) act on the exact window that called them
 * rather than on a single global "current" window.
 *
 * `untrustedSender` is true when the call did not come from the main frame of
 * a registered app window; every procedure rejects such a call.
 */
export interface TrpcContext {
	senderWindow: BrowserWindow | null;
	untrustedSender?: boolean;
}

type IpcSender = Pick<IpcMainInvokeEvent, "sender" | "senderFrame">;

export function resolveAppWindow(
	event: IpcSender,
	fromWebContents: (
		wc: Electron.WebContents,
	) => BrowserWindow | null = BrowserWindow.fromWebContents,
	isRegistered: (window: BrowserWindow) => boolean = (window) =>
		getEntry(window.id)?.window === window,
): BrowserWindow | null {
	// `fromWebContents` returns the host window for a `<webview>` guest, so the
	// sender must be the window's own WebContents.
	const window = fromWebContents(event.sender);
	if (!window || window.webContents !== event.sender) return null;
	if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame)
		return null;
	return isRegistered(window) ? window : null;
}

export async function createTrpcContext({
	event,
}: {
	event: IpcMainInvokeEvent;
}): Promise<TrpcContext> {
	const window = resolveAppWindow(event);
	return { senderWindow: window, untrustedSender: window === null };
}
