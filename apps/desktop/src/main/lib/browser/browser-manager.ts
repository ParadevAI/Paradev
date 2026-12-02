import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { totalmem } from "node:os";
import { app, BrowserWindow, clipboard, Menu, webContents } from "electron";
import { writeClipboardImage } from "main/lib/clipboard-image";
import { isDeepLinkUrl } from "main/lib/deep-link";
import type {
	DesignModeRect,
	DesignModeScreenshot,
	DesignModeSelectionResult,
} from "shared/browser-design-mode";
import { chordFromInput, type ForwardedKey } from "shared/hotkey-chord";
import { cookieRefusal, redactCookies } from "./cdp-cookie-guard";
import { createExtensionWorldFilter } from "./cdp-extension-worlds";
import { isGuestPointerPress, planGuestKeyEvent } from "./cdp-guest-input";
import {
	forwardSessionFor,
	handleTargetCommand,
	shimIds,
	tagEventSession,
} from "./cdp-target-shim";
import { DesignModeController } from "./design-mode-controller";
import { captureDesignModeScreenshot } from "./design-mode-screenshot";
import { buildDesignModeScript } from "./design-mode-script";
import { watchGuestMouseDown } from "./focus-forward";
import { buildGuestContextMenu } from "./guest-context-menu";
import { markBrowserPanePopup, shouldOpenAsPopup } from "./popup-window";
import {
	createViewportZoomForward,
	VIEWPORT_ZOOM_WORLD_ID,
} from "./viewport-zoom-forward";

interface ConsoleEntry {
	level: "log" | "warn" | "error" | "info" | "debug";
	message: string;
	timestamp: number;
}

interface PaneRegistration {
	webContentsId: number;
	/** Null for panes registered by surfaces that predate workspace scoping (v1). */
	workspaceId: string | null;
}

export interface BrowserPaneInfo {
	paneId: string;
	workspaceId: string | null;
	url: string;
	title: string;
	isLoading: boolean;
}

export interface PaneUnloadInfo {
	totalMemoryKb: number;
	panes: Record<
		string,
		{ memoryKb: number; audible: boolean; unsavedInput: boolean }
	>;
}

const FORM_EDITS_WORLD_ID = 1999;
const UNLOAD_CHECK_TIMEOUT_MS = 500;
// Comparing values with their defaults flags untouched selects, range and
// color inputs, so record real edits instead. Runs in an isolated world: the
// page cannot see or change the flag. A submit clears it.
const TRACK_FORM_EDITS_SCRIPT = `if (!globalThis.__formEdits) {
	const state = (globalThis.__formEdits = { dirty: false });
	const edited = (event) => {
		if (event.isTrusted && event.target?.closest?.("input, textarea, select, [contenteditable]")) state.dirty = true;
	};
	document.addEventListener("input", edited, true);
	document.addEventListener("change", edited, true);
	document.addEventListener("submit", () => { state.dirty = false; }, true);
}`;
const HAS_UNSAVED_INPUT_SCRIPT = "globalThis.__formEdits?.dirty === true";

export interface BrowserOpenRequest {
	workspaceId: string;
	projectId: string | null;
	url: string;
	target: "current-tab" | "new-tab";
	show: boolean;
	requestId: string;
}

interface CdpSession {
	send: (rawMessage: string) => void;
	detach: () => void;
}

const MAX_CONSOLE_ENTRIES = 500;

// A hidden pane presents no compositor frames, so `capturePage` can hang
// indefinitely or fail ("UnknownVizError" / an empty bitmap). The agent wake
// makes the renderer re-park the webview presentable, and the capture
// request itself forces a frame — but on a deeply idled guest that first
// frame lands seconds later, resolving the *next* attempt instantly. So:
// bound each attempt, retry until the deadline.
const CAPTURE_DEADLINE_MS = 15_000;
const CAPTURE_ATTEMPT_TIMEOUT_MS = 1_500;
const PREVIEW_CAPTURE_WIDTH = 720;
// The hover card stops waiting after 1.5 s; past that a capture only holds a wake.
const PREVIEW_CAPTURE_DEADLINE_MS = 1_500;
const PREVIEW_CAPTURE_RATIO = 1.6;
const CAPTURE_RETRY_INTERVAL_MS = 100;

function sanitizeUrl(url: string): string {
	if (/^https?:\/\//i.test(url) || url.startsWith("about:")) {
		return url;
	}
	if (url.startsWith("localhost") || url.startsWith("127.0.0.1")) {
		return `http://${url}`;
	}
	if (url.includes(".")) {
		return `https://${url}`;
	}
	return `https://www.google.com/search?q=${encodeURIComponent(url)}`;
}

// Schemes a guest pane may navigate to. Enforced on `will-navigate` so it holds
// no matter who initiates the load — the toolbar, a link, or a raw CDP
// `Page.navigate` (which bypasses `sanitizeUrl`). Blocks `file:`/`chrome:`/
// `devtools:`/etc. so an agent can't read local files or internal pages through
// the pane.
const ALLOWED_GUEST_SCHEMES = new Set(["http:", "https:", "about:"]);

function protocolOf(url: string): string | null {
	try {
		return new URL(url).protocol;
	} catch {
		return null;
	}
}

export function isAllowedGuestUrl(url: string): boolean {
	const protocol = protocolOf(url);
	return protocol !== null && ALLOWED_GUEST_SCHEMES.has(protocol);
}

/**
 * Shared by panes and by the popups they open. Returns a detach function. A
 * guest has no protocol handler of its own, so an app deep link is cancelled
 * in the guest and handed to `onDeepLink` instead of being dropped.
 */
function attachNavigationGuard(
	wc: Electron.WebContents,
	onDeepLink: (url: string) => void,
): () => void {
	const handler = (event: Electron.Event, url: string) => {
		if (isDeepLinkUrl(url)) {
			event.preventDefault();
			onDeepLink(url);
			return;
		}
		if (!isAllowedGuestUrl(url)) event.preventDefault();
	};
	wc.on("will-navigate", handler);
	wc.on("will-redirect", handler);
	return () => {
		try {
			wc.off("will-navigate", handler);
			wc.off("will-redirect", handler);
		} catch {
			// webContents may be destroyed
		}
	};
}

/**
 * Window options for a popup opened from a guest pane.
 *
 * Geometry is deliberately left out: Electron already parses `width`/`height`/
 * `x`/`y` from the `features` string, and options returned here outrank that
 * parse — setting them would only re-derive what Chromium worked out, and drift
 * from it. `partition` is left out for a different reason: the popup inherits
 * the opener's session, and that shared cookie jar is the point of allowing it.
 */
function popupWindowOptions(): Electron.BrowserWindowConstructorOptions {
	return {
		autoHideMenuBar: true,
		// A sign-in window has no business going fullscreen.
		fullscreenable: false,
		// `webPreferences` is deliberately not set. Electron inherits the
		// opener's security preferences and refuses to relax them, so the popup
		// is already no-Node and context-isolated. Restating them here would be
		// worse than redundant: if a value we pin ever diverges from the guest's
		// (`sandbox` especially), Electron isolates the child in its own process
		// and `window.opener` comes back null, silently breaking the one thing
		// this popup exists to preserve.
	};
}

/**
 * Resolve address-bar input to a URL the guest may load, or throw if it names
 * an explicit disallowed scheme (`file:`, `chrome:`, `data:`, `javascript:`,
 * …). Bare input keeps the address-bar heuristic (`sanitizeUrl`: host[:port] →
 * http, a dotted token → https, anything else → web search) — only an explicit
 * unsupported scheme is rejected, so a programmatic caller gets a clear error
 * instead of silently landing on a search page.
 */
export function resolveGuestUrl(input: string): string {
	const trimmed = input.trim();
	const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
	if (schemeMatch) {
		const scheme = `${(schemeMatch[1] as string).toLowerCase()}:`;
		const rest = trimmed.slice((schemeMatch[0] as string).length);
		// Tell a real scheme ("file:///…", "data:…") apart from a bare host:port
		// ("localhost:3000"), where the "scheme" is a hostname and the rest is a
		// port — only the former should be scheme-checked.
		const looksLikeHostPort = /^\d+(?:[/?#]|$)/.test(rest);
		if (!looksLikeHostPort && !ALLOWED_GUEST_SCHEMES.has(scheme)) {
			throw new Error(
				`Refusing to open a ${scheme} URL in the browser pane. Only http, https, and about: URLs are allowed.`,
			);
		}
	}
	return sanitizeUrl(trimmed);
}

/** Thrown when a pane already has a live CDP session (a single one is allowed). */
export class CdpBusyError extends Error {}

function withTimeout<T>(
	promise: Promise<T>,
	ms: number,
	message: string,
): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(message)), ms);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(err: unknown) => {
				clearTimeout(timer);
				reject(err);
			},
		);
	});
}

type ExtensionMenuItems = (
	contents: Electron.WebContents,
	params: Electron.ContextMenuParams,
) => Electron.MenuItem[];

/**
 * A cross-origin iframe has its own widget, which only Chromium's focused
 * routing reaches. Input for it keeps the debugger path, and the pane takes
 * the window focus that path needs: without it Input.insertText never
 * answers and the session stops.
 */
function focusIsInSubframeProcess(wc: Electron.WebContents): boolean {
	const focused = wc.focusedFrame;
	return focused != null && focused.processId !== wc.mainFrame.processId;
}

export type AgentPointerPress =
	| { paneId: string; phase: "start" | "focus"; pressId: string }
	| { paneId: string; phase: "end"; returnFocus: boolean };

const AGENT_PRESS_ACK_TIMEOUT_MS = 250;

class BrowserManager extends EventEmitter {
	private panes = new Map<string, PaneRegistration>();
	private consoleLogs = new Map<string, ConsoleEntry[]>();
	private consoleListeners = new Map<string, () => void>();
	private contextMenuListeners = new Map<string, () => void>();
	private extensionMenuItems: ExtensionMenuItems = () => [];
	private beforeInputListeners = new Map<string, () => void>();
	private navigationListeners = new Map<string, () => void>();
	private popupListeners = new Map<string, () => void>();
	private focusListeners = new Map<string, () => void>();
	private viewportZoomListeners = new Map<string, () => void>();
	private formEditListeners = new Map<string, () => void>();
	private cdpDetachers = new Map<string, () => void>();
	private requestedPanes = new Set<string>();
	// Ref-count of in-flight agent work per pane (a live CDP session, a
	// screenshot capture). While present the guest renderer stays
	// un-throttled — see acquireAgentWake. The entry object's identity ties
	// releases to the registration generation they were acquired under.
	private agentWakes = new Map<string, { count: number }>();
	private agentPresses = new Map<string, number>();
	private pressAcks = new Map<string, () => void>();
	// Canonical chords to suppress in the focused guest and forward for the
	// renderer to replay. Kept override/layout-aware by the renderer.
	private forwardableChords = new Set<string>();
	private designMode = new DesignModeController();

	setForwardableChords(chords: string[]): void {
		this.forwardableChords = new Set(chords);
	}

	register(paneId: string, webContentsId: number, workspaceId?: string): void {
		// Clean even when prevId === webContentsId so BrowserManager owns
		// listener idempotency; callers can re-register without duplicating.
		const prev = this.panes.get(paneId);
		if (prev != null) {
			for (const map of [
				this.consoleListeners,
				this.contextMenuListeners,
				this.beforeInputListeners,
				this.navigationListeners,
				this.popupListeners,
				this.focusListeners,
				this.viewportZoomListeners,
				this.formEditListeners,
			]) {
				const cleanup = map.get(paneId);
				if (cleanup) {
					cleanup();
					map.delete(paneId);
				}
			}
		}
		this.panes.set(paneId, {
			webContentsId,
			workspaceId: workspaceId ?? prev?.workspaceId ?? null,
		});
		const wc = webContents.fromId(webContentsId);
		if (wc) {
			// Throttling stays enabled by default so parked/offscreen persistent
			// webviews don't run at full speed in the background — except while
			// agent work is in flight on the pane (see acquireAgentWake), where a
			// throttled+hidden guest stops presenting frames and CDP input and
			// screenshots silently break.
			this.applyThrottling(paneId, wc);
			this.setupWindowOpen(paneId, wc);
			this.setupConsoleCapture(paneId, wc);
			this.setupContextMenu(paneId, wc);
			this.setupBeforeInput(paneId, wc);
			this.setupNavigationGuard(paneId, wc);
			this.setupFocusForward(paneId, wc);
			this.setupViewportZoom(paneId, wc);
			this.setupFormEditTracking(paneId, wc);
		}
		this.emit("pane-registered", {
			paneId,
			workspaceId: workspaceId ?? prev?.workspaceId ?? null,
		});
	}

	unregister(paneId: string): void {
		this.requestedPanes.delete(paneId);
		for (const map of [
			this.consoleListeners,
			this.contextMenuListeners,
			this.beforeInputListeners,
			this.navigationListeners,
			this.popupListeners,
			this.focusListeners,
			this.viewportZoomListeners,
			this.formEditListeners,
		]) {
			const cleanup = map.get(paneId);
			if (cleanup) {
				cleanup();
				map.delete(paneId);
			}
		}
		this.cdpDetachers.get(paneId)?.();
		this.designMode.cancel(paneId, "destroyed");
		this.panes.delete(paneId);
		this.consoleLogs.delete(paneId);
		// Tell subscribers when a live wake dies with the pane, so the renderer
		// doesn't keep a stale pane id in its exemption set.
		if (this.agentWakes.delete(paneId)) this.emitAgentActive();
		this.emit("pane-unregistered", { paneId });
	}

	/**
	 * Keep the pane's guest responsive while agent work is in flight (a live
	 * CDP session, an in-flight screenshot). Two halves, both required: this
	 * disables background throttling on the guest, and the `agent-active`
	 * event tells the renderer registry to park the pane's webview
	 * presentable (`opacity: 0`) instead of `visibility: hidden` — a
	 * visibility-hidden webview stops getting compositor frames entirely, so
	 * `capturePage`/`Page.captureScreenshot` hang or fail ("UnknownVizError").
	 * Ref-counted so overlapping work (a CDP session plus a screenshot)
	 * doesn't drop the wake early. Each release is bound to the wake entry it
	 * incremented: unregister() discards the entry, so a release held by
	 * work that outlived the pane (a capture can run up to 15 s) cannot
	 * decrement a wake acquired after the pane re-registered. Returns an
	 * idempotent release.
	 */
	private acquireAgentWake(paneId: string): () => void {
		let entry = this.agentWakes.get(paneId);
		if (entry) {
			entry.count += 1;
		} else {
			entry = { count: 1 };
			this.agentWakes.set(paneId, entry);
			const wc = this.getWebContents(paneId);
			if (wc) this.applyThrottling(paneId, wc);
			this.emitAgentActive();
		}
		let released = false;
		return () => {
			if (released) return;
			released = true;
			// A different (or missing) entry means the pane's wake state was
			// reset since this wake was acquired — this release is stale.
			if (this.agentWakes.get(paneId) !== entry) return;
			entry.count -= 1;
			if (entry.count <= 0) {
				this.agentWakes.delete(paneId);
				const wc = this.getWebContents(paneId);
				if (wc) this.applyThrottling(paneId, wc);
				this.emitAgentActive();
			}
		};
	}

	private applyThrottling(paneId: string, wc: Electron.WebContents): void {
		try {
			wc.setBackgroundThrottling(!this.agentWakes.has(paneId));
		} catch {
			// webContents may be destroyed
		}
	}

	/**
	 * The host window's own subframes — a page pane's iframe, the PDF viewer —
	 * swallow keystrokes the way a guest webview does: while one has focus the
	 * host document's listeners never see them. Suppress the forwardable chords
	 * there too and hand them to that window's renderer to replay. Focus in the
	 * top frame is left alone so the renderer handles the real event.
	 */
	registerHostWindow(wc: Electron.WebContents): void {
		wc.on("before-input-event", (event, input) => {
			if (input.type !== "keyDown") return;
			if (!wc.focusedFrame?.parent) return;
			const key = this.forwardableKey(input);
			if (!key) return;
			event.preventDefault();
			this.emit(`host-key-forward:${wc.id}`, key);
		});
	}

	unregisterAll(): void {
		for (const paneId of [...this.panes.keys()]) {
			this.unregister(paneId);
		}
	}

	/**
	 * Resolve a pane's live webContents. When `workspaceId` is passed (every
	 * external/bridge caller does), the pane must belong to that workspace or
	 * this returns null — so an agent authenticated for one workspace can't
	 * reach another workspace's (or org's) panes by guessing a pane id. The
	 * renderer IPC path omits it: it only ever touches its own pane.
	 */
	getWebContents(
		paneId: string,
		workspaceId?: string,
	): Electron.WebContents | null {
		const reg = this.panes.get(paneId);
		if (!reg) return null;
		if (workspaceId != null && reg.workspaceId !== workspaceId) return null;
		const wc = webContents.fromId(reg.webContentsId);
		if (!wc || wc.isDestroyed()) return null;
		return wc;
	}

	/** Live panes (dead webContents are skipped), optionally workspace-scoped. */
	listPanes(workspaceId?: string): BrowserPaneInfo[] {
		const panes: BrowserPaneInfo[] = [];
		for (const [paneId, reg] of this.panes) {
			if (workspaceId && reg.workspaceId !== workspaceId) continue;
			const wc = this.getWebContents(paneId);
			if (!wc) continue;
			panes.push({
				paneId,
				workspaceId: reg.workspaceId,
				url: wc.getURL(),
				title: wc.getTitle(),
				isLoading: wc.isLoading(),
			});
		}
		return panes;
	}

	/**
	 * Ask the renderer to open a URL in a workspace's browser pane. Consumed by
	 * the `browser.onOpenRequest` subscription; the renderer names the pane it
	 * made through `resolveOpenRequest`.
	 */
	requestOpen(request: BrowserOpenRequest): void {
		this.emit("open-request", request);
	}

	resolveOpenRequest(requestId: string, paneId: string): void {
		this.requestedPanes.add(paneId);
		this.emit(`open-resolved:${requestId}`, paneId);
	}

	/** Made for a `requestOpen`, so it is not the pane an extension's new tab is waiting for. */
	isRequestedPane(paneId: string): boolean {
		return this.requestedPanes.has(paneId);
	}

	markUse(paneId: string): void {
		this.emit("agent-use", { paneId });
	}

	whenRegistered(
		paneId: string,
		workspaceId: string,
		timeoutMs: number,
	): { ready: Promise<Electron.WebContents | null>; cancel: () => void } {
		let cancel = () => {};
		const ready = new Promise<Electron.WebContents | null>((resolve) => {
			const check = () => {
				const wc = this.getWebContents(paneId, workspaceId);
				if (!wc) return;
				cancel();
				resolve(wc);
			};
			const timer = setTimeout(() => {
				cancel();
				resolve(null);
			}, timeoutMs);
			cancel = () => {
				clearTimeout(timer);
				this.off("pane-registered", check);
			};
			this.on("pane-registered", check);
			check();
		});
		return { ready, cancel };
	}

	/** Open `url` in a new pane beside `paneId`, as a `target="_blank"` link in it does. */
	openInNewPane(paneId: string, url: string): void {
		this.emit(`new-window:${paneId}`, url);
	}

	/** Close the pane, as Cmd+W in it does. */
	requestClose(paneId: string): void {
		this.emit(`close-pane:${paneId}`);
	}

	/**
	 * Attach a raw CDP session to the pane's guest webContents. One session per
	 * pane: the platform allows a single debugger per webContents, so a second
	 * attach throws until the first detaches.
	 */
	attachCdp(
		paneId: string,
		workspaceId: string,
		onMessage: (payload: string) => void,
		onDetach: (reason: string) => void,
	): CdpSession {
		const wc = this.getWebContents(paneId, workspaceId);
		if (!wc) throw new Error(`No webContents for pane ${paneId}`);
		if (this.cdpDetachers.has(paneId)) {
			throw new CdpBusyError(
				`A CDP session is already attached to pane ${paneId}`,
			);
		}
		wc.debugger.attach("1.3");
		// Hold the wake for the whole session so input dispatch and screenshots
		// keep working while the pane's workspace is not the visible view.
		const releaseWake = this.acquireAgentWake(paneId);
		// Agent input leaves window focus where the user has it, so the page
		// must not see itself as blurred while the agent works in it.
		wc.debugger
			.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true })
			.catch(() => {
				// pane may be mid-teardown
			});

		// A browser-level CDP client (browser-use, Playwright) expects one `page`
		// target to attach to, but the guest debugger answers `Target.*` with the
		// whole process's target list (webview + host app shell). The shim in
		// `cdp-target-shim` presents this pane as a single page target and maps a
		// synthetic flatten session to the debugger's root channel.
		const ids = shimIds(paneId);
		let flatSessionId: string | null = null;
		let autoAttachEmitted = false;
		const paneUrlTitle = () => {
			try {
				return { url: wc.getURL(), title: wc.getTitle() };
			} catch {
				// webContents may be mid-navigation or destroyed
				return { url: "", title: "" };
			}
		};

		const extensionWorlds = createExtensionWorldFilter();
		let closed = false;
		const handleMessage = (
			_event: Electron.Event,
			method: string,
			params: unknown,
			sessionId?: string,
		) => {
			if (!extensionWorlds.shows(method, params)) return;
			const outSessionId = tagEventSession(sessionId, flatSessionId);
			onMessage(
				JSON.stringify({
					method,
					params: redactCookies(method, params),
					...(outSessionId ? { sessionId: outSessionId } : {}),
				}),
			);
		};
		const handleDetach = (_event: Electron.Event, reason: string) => {
			cleanup();
			onDetach(reason);
		};
		// Once the webContents is destroyed, any wc.debugger touch throws
		// synchronously ("Object has been destroyed") — so every path below
		// checks isDestroyed() before reaching for it.
		const cleanup = () => {
			if (closed) return;
			closed = true;
			if (!wc.isDestroyed()) {
				wc.debugger.off("message", handleMessage);
				wc.debugger.off("detach", handleDetach);
			}
			this.cdpDetachers.delete(paneId);
			releaseWake();
		};
		wc.debugger.on("message", handleMessage);
		wc.debugger.on("detach", handleDetach);

		const detach = () => {
			cleanup();
			if (wc.isDestroyed()) return;
			try {
				wc.debugger.detach();
			} catch {
				// debugger may already be detached
			}
		};
		// The forced path (pane unregistered while a client is attached) must
		// tell the client, so it sees a clear close instead of every later
		// command failing with "No webContents for pane …".
		this.cdpDetachers.set(paneId, () => {
			const wasOpen = !closed;
			detach();
			if (wasOpen) onDetach("pane closed");
		});

		// Commands that arrive while a pointer press waits for the renderer.
		let held: string[] | null = null;
		const handle = (rawMessage: string) => {
			{
				if (closed) return;
				// A bridge message can arrive after the guest was torn down (pane
				// closed while an agent's CDP client was mid-session). Close the
				// session the way the forced-detach path does instead of letting
				// the synchronous destroyed-webContents throw escape the ws
				// message handler and take down the main process (DESKTOP-ZS).
				if (wc.isDestroyed()) {
					detach();
					onDetach("pane closed");
					return;
				}
				let parsed: {
					id?: number;
					method?: string;
					params?: unknown;
					sessionId?: string;
				};
				try {
					parsed = JSON.parse(rawMessage);
				} catch {
					onMessage(
						JSON.stringify({
							error: { code: -32700, message: "Invalid JSON" },
						}),
					);
					return;
				}
				const { id, method, params, sessionId } = parsed;
				if (typeof method !== "string") {
					onMessage(
						JSON.stringify({
							id,
							error: { code: -32600, message: "Missing method" },
							...(sessionId ? { sessionId } : {}),
						}),
					);
					return;
				}
				const refusal =
					cookieRefusal(method, params) ??
					extensionWorlds.refusal(method, params);
				if (refusal) {
					onMessage(
						JSON.stringify({
							id,
							error: { code: -32000, message: refusal },
							...(sessionId ? { sessionId } : {}),
						}),
					);
					return;
				}
				const reply = (result: unknown) => {
					onMessage(
						JSON.stringify({
							id,
							result,
							...(sessionId ? { sessionId } : {}),
						}),
					);
				};
				// Present this pane as a single `page` target to a browser-level
				// client, instead of the guest debugger's process-wide list.
				const { url, title } = paneUrlTitle();
				const targetRes = handleTargetCommand(method, params, {
					ids,
					url,
					title,
					flatSessionId,
					autoAttachEmitted,
				});
				if (targetRes) {
					flatSessionId = targetRes.flatSessionId;
					autoAttachEmitted = targetRes.autoAttachEmitted;
					for (const ev of targetRes.events) onMessage(JSON.stringify(ev));
					reply(targetRes.result);
					// createTarget reuses the pane as the new target, so honor the
					// requested navigation here (guarded by the scheme allowlist).
					if (targetRes.navigateTo && isAllowedGuestUrl(targetRes.navigateTo)) {
						wc.debugger
							.sendCommand("Page.navigate", { url: targetRes.navigateTo })
							.catch(() => {
								// pane may be mid-teardown; navigation is best-effort
							});
					}
					return;
				}
				// The renderer-side `Page.captureScreenshot` waits for the guest's
				// next BeginFrame, which a hidden (parked) pane may never produce —
				// the field failure mode was 2-minute hangs. `capturePage` from the
				// main process forces a frame reliably, so serve the common case
				// (default viewport capture as png/jpeg) through it. Requests
				// capturePage can't honor faithfully — `clip`, `captureBeyondViewport`
				// (puppeteer full-page), or another format — keep the native path
				// rather than silently returning the wrong image. The reply echoes
				// the client's sessionId, so flattened (shim-session) requests get a
				// correctly-tagged response too.
				const shotParams = params as
					| {
							clip?: unknown;
							captureBeyondViewport?: unknown;
							format?: unknown;
							quality?: unknown;
							fromSurface?: unknown;
							optimizeForSpeed?: unknown;
					  }
					| undefined;
				const format = shotParams?.format;
				if (
					method === "Page.captureScreenshot" &&
					shotParams?.clip == null &&
					shotParams?.captureBeyondViewport !== true &&
					shotParams?.fromSurface !== false &&
					shotParams?.optimizeForSpeed !== true &&
					(format == null || format === "png" || format === "jpeg")
				) {
					const quality = shotParams?.quality;
					this.capturePageImage(paneId)
						.then((image) => {
							if (closed) return;
							const data =
								format === "jpeg"
									? image
											.toJPEG(typeof quality === "number" ? quality : 80)
											.toString("base64")
									: image.toPNG().toString("base64");
							reply({ data });
						})
						.catch((err: unknown) => {
							if (closed) return;
							onMessage(
								JSON.stringify({
									id,
									error: {
										code: -32000,
										message: err instanceof Error ? err.message : String(err),
									},
									...(sessionId ? { sessionId } : {}),
								}),
							);
						});
					return;
				}
				// `will-navigate` doesn't fire for CDP-initiated navigations, so the
				// scheme allowlist is re-checked here — otherwise `Page.navigate`
				// could point the guest at file:// / chrome:// and read it back.
				if (method === "Page.navigate") {
					const navUrl = (params as { url?: unknown } | undefined)?.url;
					if (typeof navUrl === "string" && !isAllowedGuestUrl(navUrl)) {
						onMessage(
							JSON.stringify({
								id,
								error: {
									code: -32000,
									message: `Navigation to ${navUrl} is not allowed`,
								},
								...(sessionId ? { sessionId } : {}),
							}),
						);
						return;
					}
				}
				// Chromium resizes the guest's view for these without checking it
				// still has one, and a crashed renderer's view is gone: forwarding
				// either segfaults the main process (DESKTOP-195).
				if (
					(method === "Emulation.setDeviceMetricsOverride" ||
						method === "Emulation.setVisibleSize") &&
					wc.isCrashed()
				) {
					onMessage(
						JSON.stringify({
							id,
							error: {
								code: -32000,
								message: `${method} is unavailable while the page is crashed; navigate it to recover`,
							},
							...(sessionId ? { sessionId } : {}),
						}),
					);
					return;
				}
				// The synthetic flatten session maps to the debugger's root
				// channel, so strip it before forwarding; the response still
				// echoes the client's original sessionId above.
				const forwardSessionId = forwardSessionFor(sessionId, flatSessionId);
				const isKeyInput =
					method === "Input.dispatchKeyEvent" || method === "Input.insertText";
				if (isKeyInput && !focusIsInSubframeProcess(wc)) {
					this.sendGuestKeyInput(wc, method, params).then(
						() => {
							if (!closed) reply({});
						},
						(err: unknown) => {
							if (closed) return;
							onMessage(
								JSON.stringify({
									id,
									error: {
										code: -32000,
										message: err instanceof Error ? err.message : String(err),
									},
									...(sessionId ? { sessionId } : {}),
								}),
							);
						},
					);
					return;
				}
				const forward = (endPress: ((returnFocus: boolean) => void) | null) => {
					if (closed || wc.isDestroyed()) {
						endPress?.(false);
						return;
					}
					wc.debugger
						.sendCommand(method, params, forwardSessionId)
						.then((result) => {
							endPress?.(!focusIsInSubframeProcess(wc));
							if (closed) return;
							onMessage(
								JSON.stringify({
									id,
									result: result ?? {},
									...(sessionId ? { sessionId } : {}),
								}),
							);
						})
						.catch((err: unknown) => {
							endPress?.(false);
							if (closed) return;
							onMessage(
								JSON.stringify({
									id,
									error: {
										code: -32000,
										message: err instanceof Error ? err.message : String(err),
									},
									...(sessionId ? { sessionId } : {}),
								}),
							);
						});
				};
				const forwardAfter = <T>(
					ready: Promise<T>,
					then: (value: T) => void,
				) => {
					held = [];
					void ready.then((value) => {
						then(value);
						const waiting = held ?? [];
						held = null;
						for (const message of waiting) send(message);
					});
				};
				if (isGuestPointerPress(method, params)) {
					forwardAfter(this.beginAgentPress(paneId), forward);
				} else if (isKeyInput) {
					forwardAfter(this.giveGuestWindowFocus(paneId), () => forward(null));
				} else {
					forward(null);
				}
			}
		};
		const send = (rawMessage: string) => {
			if (held) held.push(rawMessage);
			else handle(rawMessage);
		};

		return {
			send,
			detach,
		};
	}

	/**
	 * Chromium routes CDP key input to the focused frame of the whole window,
	 * which is the user's terminal or another pane unless this guest has
	 * focus. Send it to the guest's own widget instead.
	 */
	private async sendGuestKeyInput(
		wc: Electron.WebContents,
		method: string,
		params: unknown,
	): Promise<void> {
		if (method === "Input.insertText") {
			const text = (params as { text?: unknown } | undefined)?.text;
			if (typeof text !== "string") throw new Error("text is required");
			await wc.insertText(text);
			return;
		}
		const plan = planGuestKeyEvent(params);
		if (!plan) {
			throw new Error("This key event cannot be sent to a browser pane");
		}
		for (const event of plan.events) wc.sendInputEvent(event);
		if (plan.insertText) await wc.insertText(plan.insertText);
		for (const command of plan.editCommands) {
			// `wc.paste()` and the other edit methods act on the focused frame of
			// the window, like the key events they stand in for.
			if (command === "paste") await wc.insertText(await clipboard.readText());
			else await this.runGuestEditCommand(wc, command);
		}
		// The reply must not overtake the events in the guest renderer.
		await wc.debugger.sendCommand("Runtime.evaluate", { expression: "0" });
	}

	private async runGuestEditCommand(
		wc: Electron.WebContents,
		command: string,
	): Promise<void> {
		await wc.debugger.sendCommand("Runtime.evaluate", {
			expression: `(()=>{let d=document;while(d.activeElement?.contentDocument)d=d.activeElement.contentDocument;d.execCommand(${JSON.stringify(command)})})()`,
			userGesture: true,
		});
	}

	/**
	 * A pointer press makes Chromium move window focus into the guest. While
	 * one is in flight the pane does not activate. The renderer notes where
	 * focus is before the press goes out and gives it back at the end.
	 */
	private async beginAgentPress(
		paneId: string,
	): Promise<(returnFocus: boolean) => void> {
		this.agentPresses.set(paneId, (this.agentPresses.get(paneId) ?? 0) + 1);
		// The renderer must read where focus is before the press moves it.
		await this.askRenderer((pressId) => ({ paneId, phase: "start", pressId }));
		return (returnFocus) => {
			const left = (this.agentPresses.get(paneId) ?? 1) - 1;
			if (left > 0) this.agentPresses.set(paneId, left);
			else this.agentPresses.delete(paneId);
			this.emitAgentPress({ paneId, phase: "end", returnFocus });
		};
	}

	/** Resolves once the renderer has put keyboard focus in the pane's webview. */
	private giveGuestWindowFocus(paneId: string): Promise<void> {
		return this.askRenderer((pressId) => ({ paneId, phase: "focus", pressId }));
	}

	private askRenderer(
		request: (pressId: string) => AgentPointerPress,
	): Promise<void> {
		if (this.listenerCount("agent-pointer-press") === 0) {
			return Promise.resolve();
		}
		const pressId = randomUUID();
		return new Promise<void>((resolve) => {
			const acked = () => {
				clearTimeout(timer);
				this.pressAcks.delete(pressId);
				resolve();
			};
			const timer = setTimeout(acked, AGENT_PRESS_ACK_TIMEOUT_MS);
			this.pressAcks.set(pressId, acked);
			this.emitAgentPress(request(pressId));
		});
	}

	ackAgentPress(pressId: string): void {
		this.pressAcks.get(pressId)?.();
	}

	private emitAgentPress(press: AgentPointerPress): void {
		this.emit("agent-pointer-press", press);
	}

	async getUnloadInfo(paneIds: string[]): Promise<PaneUnloadInfo> {
		const memoryByPid = new Map(
			app
				.getAppMetrics()
				.map((metric) => [metric.pid, metric.memory.workingSetSize]),
		);
		const panesByPid = new Map<number, number>();
		for (const paneId of this.panes.keys()) {
			const pid = this.getWebContents(paneId)?.getOSProcessId();
			if (pid) panesByPid.set(pid, (panesByPid.get(pid) ?? 0) + 1);
		}
		const panes: PaneUnloadInfo["panes"] = {};
		await Promise.all(
			paneIds.map(async (paneId) => {
				const wc = this.getWebContents(paneId);
				if (!wc) return;
				const pid = wc.getOSProcessId();
				panes[paneId] = {
					// A process can serve several panes; split its memory between them.
					memoryKb: (memoryByPid.get(pid) ?? 0) / (panesByPid.get(pid) ?? 1),
					audible: wc.isCurrentlyAudible(),
					unsavedInput: await withTimeout(
						wc.executeJavaScriptInIsolatedWorld(FORM_EDITS_WORLD_ID, [
							{ code: HAS_UNSAVED_INPUT_SCRIPT },
						]),
						UNLOAD_CHECK_TIMEOUT_MS,
						"unsaved input check timed out",
					).then(
						(result) => result === true,
						() => false,
					),
				};
			}),
		);
		return { totalMemoryKb: Math.round(totalmem() / 1024), panes };
	}

	/**
	 * Panes with agent work in flight (live CDP session or capture). The
	 * renderer parks these presentable and exempts them from LRU eviction.
	 */
	getAgentActivePaneIds(): string[] {
		return [...this.agentWakes.keys()];
	}

	private emitAgentActive(): void {
		this.emit("agent-active", { paneIds: this.getAgentActivePaneIds() });
	}

	navigate(paneId: string, url: string, workspaceId?: string): void {
		// Resolve first: a disallowed scheme throws here rather than silently
		// becoming a web search, so the caller gets a clear error.
		const resolved = resolveGuestUrl(url);
		const wc = this.getWebContents(paneId, workspaceId);
		if (!wc) throw new Error(`No webContents for pane ${paneId}`);
		wc.loadURL(resolved);
	}

	async screenshot(
		paneId: string,
	): Promise<{ image: Electron.NativeImage; url: string }> {
		const image = await this.capturePageImage(paneId);
		await writeClipboardImage(image);
		const wc = this.getWebContents(paneId);
		return { image, url: wc?.getURL() ?? "" };
	}

	/** A link preview card's picture of an open page; leaves the clipboard alone. */
	async capturePreview(
		paneId: string,
	): Promise<{ dataUrl: string; width: number; height: number }> {
		const image = await this.capturePageImage(
			paneId,
			undefined,
			PREVIEW_CAPTURE_DEADLINE_MS,
		);
		const size = image.getSize();
		const top = image.crop({
			x: 0,
			y: 0,
			width: size.width,
			height: Math.min(
				size.height,
				Math.round(size.width / PREVIEW_CAPTURE_RATIO),
			),
		});
		const scaled =
			size.width > PREVIEW_CAPTURE_WIDTH
				? top.resize({ width: PREVIEW_CAPTURE_WIDTH })
				: top;
		const { width, height } = scaled.getSize();
		const jpeg = scaled.toJPEG(80).toString("base64");
		return { dataUrl: `data:image/jpeg;base64,${jpeg}`, width, height };
	}

	/** Screenshot for programmatic callers — must not clobber the clipboard. */
	async capturePng(paneId: string, workspaceId?: string): Promise<string> {
		const image = await this.capturePageImage(paneId, workspaceId);
		return image.toPNG().toString("base64");
	}

	private async capturePageImage(
		paneId: string,
		workspaceId?: string,
		deadlineMs = CAPTURE_DEADLINE_MS,
	): Promise<Electron.NativeImage> {
		const wc = this.getWebContents(paneId, workspaceId);
		if (!wc) throw new Error(`No webContents for pane ${paneId}`);
		// Transient wake: a hidden pane presents no frames, so an un-waked
		// capture hangs or fails with "UnknownVizError".
		const releaseWake = this.acquireAgentWake(paneId);
		try {
			const deadline = Date.now() + deadlineMs;
			let lastError: unknown = null;
			do {
				try {
					// An abandoned attempt is not wasted: its copy request still
					// forces a frame, which the next attempt captures instantly.
					const image = await withTimeout(
						wc.capturePage(),
						CAPTURE_ATTEMPT_TIMEOUT_MS,
						`Screenshot attempt for pane ${paneId} timed out`,
					);
					if (!image.isEmpty()) return image;
					lastError = new Error(
						`Captured an empty image for pane ${paneId} — its renderer produced no frame`,
					);
				} catch (err) {
					lastError = err;
				}
				await new Promise((resolve) =>
					setTimeout(resolve, CAPTURE_RETRY_INTERVAL_MS),
				);
			} while (Date.now() < deadline);
			throw lastError instanceof Error
				? lastError
				: new Error(`Screenshot failed for pane ${paneId}`);
		} finally {
			releaseWake();
		}
	}

	async evaluateJS(
		paneId: string,
		code: string,
		workspaceId?: string,
	): Promise<unknown> {
		const wc = this.getWebContents(paneId, workspaceId);
		if (!wc) throw new Error(`No webContents for pane ${paneId}`);
		return wc.executeJavaScript(code);
	}

	getConsoleLogs(paneId: string, workspaceId?: string): ConsoleEntry[] {
		if (!this.getWebContents(paneId, workspaceId)) return [];
		return this.consoleLogs.get(paneId) ?? [];
	}

	/**
	 * Enable/disable design mode on a pane. Enabling injects the element-picker
	 * overlay into the guest; disabling cancels any in-flight selection and
	 * tears the overlay down. Re-injection is idempotent.
	 */
	async setDesignMode(paneId: string, enabled: boolean): Promise<boolean> {
		const wc = this.getWebContents(paneId);
		if (!wc) return false;
		if (!enabled) {
			const hadActiveOp = this.designMode.hasActiveOp(paneId);
			this.designMode.cancel(paneId, "user");
			// Cancelling an active op already injects the teardown; only a bare
			// overlay (selection settled, composer showing) still needs one.
			if (hadActiveOp) return true;
			try {
				await wc.executeJavaScript(buildDesignModeScript("teardown"));
				return true;
			} catch {
				return false;
			}
		}
		try {
			await wc.executeJavaScript(buildDesignModeScript("arm"));
			return true;
		} catch {
			return false;
		}
	}

	/** Await one design-mode element selection; resolves exactly once. */
	awaitDesignSelection(
		paneId: string,
		opId: string,
	): Promise<DesignModeSelectionResult> {
		const wc = this.getWebContents(paneId);
		if (!wc) {
			return Promise.resolve({
				opId,
				kind: "error",
				reason: `No webContents for pane ${paneId}`,
			});
		}
		return this.designMode.awaitSelection(paneId, opId, wc);
	}

	cancelDesignSelection(paneId: string): void {
		this.designMode.cancel(paneId, "user");
	}

	/** Screenshot of the guest cropped to a selected element's viewport rect. */
	async captureDesignScreenshot(
		paneId: string,
		rect: DesignModeRect,
	): Promise<DesignModeScreenshot | null> {
		const wc = this.getWebContents(paneId);
		if (!wc) return null;
		// capturePageImage brings the agent wake + per-attempt timeout + retry —
		// a bare capturePage() hangs on a pane that goes hidden mid-capture.
		return captureDesignModeScreenshot(rect, wc, () =>
			this.capturePageImage(paneId),
		);
	}

	openDevTools(paneId: string): void {
		const wc = this.getWebContents(paneId);
		if (!wc) return;
		wc.openDevTools({ mode: "detach" });
	}

	/**
	 * Emulate a fixed device viewport (Chrome's "device toolbar"), or clear the
	 * emulation when `params` is null. Device metrics live on the main-process
	 * `WebContents`, not the renderer-side `<webview>` tag, so this is the one
	 * viewport control that can't be done directly from the registry.
	 */
	setDeviceEmulation(
		paneId: string,
		params: { width: number; height: number } | null,
	): void {
		const wc = this.getWebContents(paneId);
		// Electron's emulation calls dereference the renderer's view, which a
		// crashed guest no longer has.
		if (!wc || wc.isCrashed()) return;
		if (!params) {
			wc.disableDeviceEmulation();
			return;
		}
		wc.enableDeviceEmulation({
			screenPosition: "mobile",
			screenSize: { width: params.width, height: params.height },
			viewPosition: { x: 0, y: 0 },
			deviceScaleFactor: 0,
			viewSize: { width: params.width, height: params.height },
			scale: 1,
		});
	}

	// Block navigations to disallowed schemes (file:, chrome:, devtools:, …) on
	// the guest itself, so the policy holds whether the load came from the
	// toolbar, a link, or a raw CDP `Page.navigate` (which skips sanitizeUrl).
	private setupNavigationGuard(paneId: string, wc: Electron.WebContents): void {
		this.navigationListeners.set(
			paneId,
			attachNavigationGuard(wc, (url) => this.emit("deep-link", url)),
		);
	}

	private setupWindowOpen(paneId: string, wc: Electron.WebContents): void {
		wc.setWindowOpenHandler((details) =>
			this.resolveWindowOpen(paneId, details),
		);
		const onCreated = (window: Electron.BrowserWindow) => {
			this.configurePopupWindow(paneId, window);
		};
		wc.on("did-create-window", onCreated);
		this.popupListeners.set(paneId, () => {
			try {
				wc.off("did-create-window", onCreated);
			} catch {
				// webContents may be destroyed
			}
		});
	}

	/**
	 * Decide what a guest's `window.open` should do.
	 *
	 * A `target="_blank"` link (a tab disposition) keeps the pane behaviour: deny
	 * the native window and let the renderer open the URL as a split. The one
	 * exception is an OAuth authorization URL, which arrives with the same
	 * disposition when a site opens sign-in via a bare `window.open(url)` but
	 * cannot survive losing its opener — see `shouldOpenAsPopup`.
	 *
	 * A real popup has to stay a real popup. `window.open(url, name, "width=…")`
	 * is how "Sign in with Google" flows work (Firebase `signInWithPopup`, Google
	 * Identity Services, Auth0): the popup hands its result back through
	 * `window.opener` and then closes itself. Re-opening that URL as a detached
	 * pane drops both the opener and the window name, so the flow can never
	 * complete — the reported symptom is Google bouncing the callback to
	 * `accounts.google.com/CookieMismatch` (SUPER-1272). Allowing the window also
	 * keeps it on the opener's session, so it shares the pane's cookie jar.
	 */
	private resolveWindowOpen(
		paneId: string,
		details: Electron.HandlerDetails,
	): Electron.WindowOpenHandlerResponse {
		if (isDeepLinkUrl(details.url)) {
			this.emit("deep-link", details.url);
			return { action: "deny" };
		}
		if (!isAllowedGuestUrl(details.url)) return { action: "deny" };
		if (shouldOpenAsPopup(details)) {
			return {
				action: "allow",
				// The default, but worth stating: a sign-in popup must not
				// outlive the page that opened it.
				outlivesOpener: false,
				overrideBrowserWindowOptions: popupWindowOptions(),
			};
		}
		this.openInNewPane(paneId, details.url);
		return { action: "deny" };
	}

	/**
	 * A popup loads arbitrary web content in the pane's session, so it gets the
	 * pane's scheme guard, and the same window-open policy so the nested consent
	 * window Google opens mid-flow stays a popup too.
	 *
	 * `popup-created` is what makes the window a tab for extensions. Chrome
	 * counts a popup as a tab of its own window; while the extension host knew
	 * only about panes, a password manager asking `chrome.tabs.query({active:
	 * true, currentWindow: true})` for the field it was filling got the pane
	 * behind the popup instead.
	 */
	private configurePopupWindow(
		paneId: string,
		window: Electron.BrowserWindow,
	): void {
		const wc = window.webContents;
		markBrowserPanePopup(wc);
		wc.on("context-menu", (_event, params) => {
			this.popupContextMenu(wc, params);
		});
		const detachGuard = attachNavigationGuard(wc, (url) =>
			this.emit("deep-link", url),
		);
		wc.setWindowOpenHandler((details) =>
			this.resolveWindowOpen(paneId, details),
		);
		wc.on("did-create-window", (child) => {
			this.configurePopupWindow(paneId, child);
		});
		window.on("closed", detachGuard);
		// Last, and guarded: a listener that throws must not leave the popup
		// without its scheme guard and window-open policy.
		try {
			this.emit("popup-created", { window });
		} catch (error) {
			console.error("[browser-manager] A popup listener failed:", error);
		}
	}

	/** Items extensions add with `chrome.contextMenus`, for the pane's right-click menu. */
	setExtensionMenuItems(items: ExtensionMenuItems): void {
		this.extensionMenuItems = items;
	}

	// An extension's broken menu must not take the page's own menu with it.
	private safeExtensionMenuItems(
		...args: Parameters<ExtensionMenuItems>
	): Electron.MenuItem[] {
		try {
			return this.extensionMenuItems(...args);
		} catch (error) {
			console.error("[browser-manager] Extension menu items failed:", error);
			return [];
		}
	}

	private setupContextMenu(paneId: string, wc: Electron.WebContents): void {
		const handler = (
			_event: Electron.Event,
			params: Electron.ContextMenuParams,
		) => {
			this.popupContextMenu(wc, params, (url) =>
				this.emit(`context-menu-action:${paneId}`, {
					action: "open-in-split" as const,
					url,
				}),
			);
		};

		wc.on("context-menu", handler);
		this.contextMenuListeners.set(paneId, () => {
			try {
				wc.off("context-menu", handler);
			} catch {
				// webContents may be destroyed
			}
		});
	}

	private popupContextMenu(
		wc: Electron.WebContents,
		params: Electron.ContextMenuParams,
		openInSplit?: (url: string) => void,
	): void {
		const menu = Menu.buildFromTemplate(
			buildGuestContextMenu({
				wc,
				params,
				extensionItems: this.safeExtensionMenuItems(wc, params),
				openInSplit,
			}),
		);
		// Without a window the menu goes to whichever one has focus, which is
		// the window behind a popup that has not been clicked into yet.
		const window = BrowserWindow.fromWebContents(wc.hostWebContents ?? wc);
		menu.popup(window ? { window } : undefined);
	}

	/** The keystroke as a forwardable chord, or null when it is not one. */
	private forwardableKey(input: Electron.Input): ForwardedKey | null {
		const chord = chordFromInput(input);
		if (!chord || !this.forwardableChords.has(chord)) return null;
		return {
			key: input.key,
			code: input.code,
			meta: input.meta,
			control: input.control,
			alt: input.alt,
			shift: input.shift,
		};
	}

	// When a webview has focus, keystrokes route to the guest renderer — host
	// `react-hotkeys-hook` listeners never see them and the menu's CmdOrCtrl+W
	// accelerator closes the whole window. `before-input-event` fires in the
	// main process before both, so we intercept CmdOrCtrl+W/R and any
	// renderer-registered forwardable chord here. Everything else falls through
	// untouched, keeping in-page shortcuts (copy/paste/find/…) working.
	private setupBeforeInput(paneId: string, wc: Electron.WebContents): void {
		const handler = (event: Electron.Event, input: Electron.Input): void => {
			if (input.type !== "keyDown") return;

			if ((input.meta || input.control) && !input.shift && !input.alt) {
				const key = input.key.toLowerCase();
				if (key === "w") {
					event.preventDefault();
					this.requestClose(paneId);
					return;
				}
				if (key === "r") {
					event.preventDefault();
					this.emit(`reload-pane:${paneId}`);
					return;
				}
			}

			const key = this.forwardableKey(input);
			if (!key) return;
			event.preventDefault();
			this.emit(`key-forward:${paneId}`, key);
		};

		wc.on("before-input-event", handler);
		this.beforeInputListeners.set(paneId, () => {
			try {
				wc.off("before-input-event", handler);
			} catch {
				// webContents may be destroyed
			}
		});
	}

	/**
	 * A click inside the guest never reaches the pane's own mousedown handler:
	 * the webview is a separate WebContents, hoisted outside the pane tree.
	 * `WebContents.on('focus')` does not fire for a `<webview>` guest, so watch
	 * the guest's mouse input instead.
	 */
	private setupFocusForward(paneId: string, wc: Electron.WebContents): void {
		const stop = watchGuestMouseDown(wc, () => {
			if (this.agentPresses.has(paneId)) return;
			this.emit(`pane-focus:${paneId}`);
			this.emit("pane-focused", { paneId });
		});
		this.focusListeners.set(paneId, () => {
			try {
				stop();
			} catch {
				// webContents may be destroyed
			}
		});
	}

	private setupViewportZoom(paneId: string, wc: Electron.WebContents): void {
		const forward = createViewportZoomForward({
			runScript: (code) =>
				wc.executeJavaScriptInIsolatedWorld(VIEWPORT_ZOOM_WORLD_ID, [{ code }]),
			onViewport: (viewport) => this.emit(`viewport-zoom:${paneId}`, viewport),
		});
		wc.on("dom-ready", forward.rearm);
		this.viewportZoomListeners.set(paneId, () => {
			forward.cancel();
			try {
				wc.off("dom-ready", forward.rearm);
			} catch {
				// webContents may be destroyed
			}
		});
		forward.rearm();
	}

	private setupFormEditTracking(
		paneId: string,
		wc: Electron.WebContents,
	): void {
		const install = (): void => {
			Promise.resolve()
				.then(() =>
					wc.executeJavaScriptInIsolatedWorld(FORM_EDITS_WORLD_ID, [
						{ code: TRACK_FORM_EDITS_SCRIPT },
					]),
				)
				.catch(() => {
					// Mid-navigation or a crashed page; the next dom-ready installs again.
				});
		};
		wc.on("dom-ready", install);
		this.formEditListeners.set(paneId, () => {
			try {
				wc.off("dom-ready", install);
			} catch {
				// webContents may be destroyed
			}
		});
		install();
	}

	private setupConsoleCapture(paneId: string, wc: Electron.WebContents): void {
		const LEVEL_MAP: Record<
			Electron.WebContentsConsoleMessageEventParams["level"],
			ConsoleEntry["level"]
		> = {
			debug: "debug",
			info: "log",
			warning: "warn",
			error: "error",
		};

		const handler = ({
			level,
			message,
		}: Electron.Event<Electron.WebContentsConsoleMessageEventParams>) => {
			const entries = this.consoleLogs.get(paneId) ?? [];
			entries.push({
				level: LEVEL_MAP[level],
				message,
				timestamp: Date.now(),
			});
			if (entries.length > MAX_CONSOLE_ENTRIES) {
				entries.splice(0, entries.length - MAX_CONSOLE_ENTRIES);
			}
			this.consoleLogs.set(paneId, entries);
			this.emit(`console:${paneId}`, entries[entries.length - 1]);
		};

		wc.on("console-message", handler);
		this.consoleListeners.set(paneId, () => {
			try {
				wc.off("console-message", handler);
			} catch {
				// webContents may be destroyed
			}
		});
	}
}

export const browserManager = new BrowserManager();
