import { EventEmitter } from "node:events";
import { PAGE_PINCH_ZOOM_LIMITS } from "@superset/shared/page-zoom";
import { type BrowserWindow, WebContentsView } from "electron";
import {
	BROWSER_BACKGROUND_SIZE,
	BROWSER_PARTITION,
	BROWSER_ZOOM,
} from "shared/constants";

export interface PaneViewRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** `parked` keeps the page rendering for an agent; `hidden` lets it idle. */
export type PaneViewPlacement = "shown" | "parked" | "hidden";

interface PaneViewState {
	canGoBack: boolean;
	canGoForward: boolean;
	zoomFactor: number;
}

export type PaneViewEvent = { paneId: string } & PaneViewState &
	(
		| { type: "did-start-loading" | "did-stop-loading" | "destroyed" }
		| { type: "zoom-changed" }
		| { type: "focus" | "blur" }
		| { type: "did-navigate"; url: string }
		| { type: "did-navigate-in-page"; url: string }
		| { type: "page-title-updated"; title: string }
		| { type: "page-favicon-updated"; favicons: string[] }
		| {
				type: "did-fail-load";
				errorCode: number;
				errorDescription: string;
				validatedURL: string;
		  }
		| { type: "found-in-page"; result: Electron.Result }
	);

interface PaneView {
	view: WebContentsView;
	window: BrowserWindow;
	placed?: { rect: PaneViewRect; placement: PaneViewPlacement };
	fullscreen?: boolean;
}

const PARKED_X = -20_000;
export type PaneZoomDirection = "in" | "out";
const paneContents = new WeakSet<Electron.WebContents>();

/** A browser pane's page, which navigates in place like a browser tab. */
export function isPaneViewContents(contents: Electron.WebContents): boolean {
	return paneContents.has(contents);
}

/**
 * Each browser pane is a top-level WebContents in its own native view. An
 * agent's CDP input then stays in that page: a `<webview>` guest shares the
 * window's focus, so input sent to it moved the user's keyboard focus.
 */
class PaneViews extends EventEmitter {
	private views = new Map<string, PaneView>();
	private watchedWindows = new WeakSet<BrowserWindow>();

	create(paneId: string, window: BrowserWindow, url: string): number {
		const existing = this.views.get(paneId);
		if (existing && !existing.view.webContents.isDestroyed()) {
			return existing.view.webContents.id;
		}
		const view = new WebContentsView({
			webPreferences: {
				partition: BROWSER_PARTITION,
				focusOnNavigation: false,
				sandbox: true,
				contextIsolation: true,
				nodeIntegration: false,
			},
		});
		const wc = view.webContents;
		paneContents.add(wc);
		// Electron turns pinch zoom off unless a page is given limits.
		void wc
			.setVisualZoomLevelLimits(
				PAGE_PINCH_ZOOM_LIMITS.min,
				PAGE_PINCH_ZOOM_LIMITS.max,
			)
			.catch(() => {});
		view.setVisible(false);
		// macOS skips layout outside the window. Give the page a viewport
		// before attaching it so its first background screenshot has a frame.
		view.setBounds({ x: PARKED_X, y: 0, ...BROWSER_BACKGROUND_SIZE });
		window.contentView.addChildView(view);
		this.views.set(paneId, { view, window });
		this.watchWindow(window);
		this.forwardEvents(paneId, window, view);
		this.watchFullscreen(paneId, wc);
		void wc.loadURL(url).catch(() => {});
		return wc.id;
	}

	place(paneId: string, rect: PaneViewRect, placement: PaneViewPlacement) {
		const entry = this.views.get(paneId);
		if (!entry || entry.view.webContents.isDestroyed()) return;
		entry.placed = { rect, placement };
		this.applyBounds(entry);
	}

	private applyBounds(entry: PaneView): void {
		// A page that the user cannot see, such as one an agent drives in a
		// background tab, must not come up over the window.
		if (entry.fullscreen && entry.placed?.placement === "shown") {
			const { width, height } = entry.window.getContentBounds();
			entry.view.setBounds({ x: 0, y: 0, width, height });
			entry.view.setVisible(true);
			return;
		}
		if (!entry.placed) {
			entry.view.setVisible(false);
			return;
		}
		const { rect, placement } = entry.placed;
		const zoom = entry.window.webContents.getZoomFactor();
		const bounds = {
			x: Math.round(rect.x * zoom),
			y: Math.round(rect.y * zoom),
			width: Math.max(1, Math.round(rect.width * zoom)),
			height: Math.max(1, Math.round(rect.height * zoom)),
		};
		if (placement !== "shown") bounds.x = PARKED_X;
		entry.view.setBounds(bounds);
		entry.view.setVisible(placement !== "hidden");
	}

	/** A page in HTML fullscreen fills the window, above every other pane. */
	private watchFullscreen(paneId: string, wc: Electron.WebContents): void {
		const set = (fullscreen: boolean) => {
			const entry = this.views.get(paneId);
			if (!entry || entry.view.webContents !== wc) return;
			entry.fullscreen = fullscreen;
			if (fullscreen) entry.window.contentView.addChildView(entry.view);
			this.applyBounds(entry);
		};
		wc.on("enter-html-full-screen", () => set(true));
		wc.on("leave-html-full-screen", () => set(false));
	}

	/** Zoom is per origin, so the step starts from what the page renders at now. */
	stepZoom(paneId: string, direction: PaneZoomDirection): number | null {
		const wc = this.views.get(paneId)?.view.webContents;
		if (!wc || wc.isDestroyed()) return null;
		const delta = direction === "in" ? BROWSER_ZOOM.step : -BROWSER_ZOOM.step;
		const factor = Math.min(
			BROWSER_ZOOM.max,
			Math.max(
				BROWSER_ZOOM.min,
				Math.round((wc.getZoomFactor() + delta) * 100) / 100,
			),
		);
		wc.setZoomFactor(factor);
		return factor;
	}

	/**
	 * Chromium reports Ctrl + wheel as a zoom request on Windows and Linux.
	 * macOS sends no such request, as in Chrome.
	 */
	private watchWheelZoom(
		paneId: string,
		wc: Electron.WebContents,
		onZoom: () => void,
	): void {
		wc.on("zoom-changed", (_event, direction) => {
			if (this.stepZoom(paneId, direction) !== null) onZoom();
		});
	}

	destroy(paneId: string): void {
		const entry = this.views.get(paneId);
		if (!entry) return;
		this.views.delete(paneId);
		try {
			entry.window.contentView.removeChildView(entry.view);
		} catch {
			// window may be destroyed
		}
		if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close();
	}

	/** For a renderer that subscribed after the page began to load. */
	committed(paneId: string) {
		const wc = this.views.get(paneId)?.view.webContents;
		if (!wc || wc.isDestroyed()) return null;
		return {
			url: wc.getURL(),
			title: wc.getTitle(),
			isLoading: wc.isLoading(),
			canGoBack: wc.navigationHistory.canGoBack(),
			canGoForward: wc.navigationHistory.canGoForward(),
			zoomFactor: wc.getZoomFactor(),
		};
	}

	windowOf(contents: Electron.WebContents): BrowserWindow | null {
		for (const { view, window } of this.views.values()) {
			if (view.webContents === contents) return window;
		}
		return null;
	}

	private destroyForWindow(window: BrowserWindow): void {
		for (const [paneId, entry] of [...this.views]) {
			if (entry.window === window) this.destroy(paneId);
		}
	}

	private watchWindow(window: BrowserWindow): void {
		if (this.watchedWindows.has(window)) return;
		this.watchedWindows.add(window);
		window.once("closed", () => this.destroyForWindow(window));
		// A reloaded renderer has no record of the views it made before.
		window.webContents.on("did-start-navigation", (details) => {
			if (details.isMainFrame && !details.isSameDocument) {
				this.destroyForWindow(window);
			}
		});
	}

	private forwardEvents(
		paneId: string,
		window: BrowserWindow,
		view: WebContentsView,
	): void {
		const wc = view.webContents;
		const state = (): PaneViewState => ({
			canGoBack: wc.navigationHistory.canGoBack(),
			canGoForward: wc.navigationHistory.canGoForward(),
			zoomFactor: wc.getZoomFactor(),
		});
		const send = (event: Record<string, unknown>) => {
			if (wc.isDestroyed()) return;
			this.emit(`event:${window.id}`, { paneId, ...state(), ...event });
		};
		for (const type of [
			"did-start-loading",
			"did-stop-loading",
			"focus",
			"blur",
		] as const) {
			wc.on(type as "focus", () => send({ type }));
		}
		wc.on("did-navigate", (_e, url) => send({ type: "did-navigate", url }));
		wc.on("did-navigate-in-page", (_e, url, isMainFrame) => {
			if (isMainFrame) send({ type: "did-navigate-in-page", url });
		});
		wc.on("page-title-updated", (_e, title) =>
			send({ type: "page-title-updated", title }),
		);
		wc.on("page-favicon-updated", (_e, favicons) =>
			send({ type: "page-favicon-updated", favicons }),
		);
		wc.on(
			"did-fail-load",
			(_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
				if (!isMainFrame) return;
				send({
					type: "did-fail-load",
					errorCode,
					errorDescription,
					validatedURL,
				});
			},
		);
		wc.on("found-in-page", (_e, result) =>
			send({ type: "found-in-page", result }),
		);
		this.watchWheelZoom(paneId, wc, () => send({ type: "zoom-changed" }));
		// Electron clears `view.webContents` before this event fires.
		wc.once("destroyed", () => {
			if (this.views.get(paneId)?.view !== view) return;
			this.views.delete(paneId);
			this.emit(`event:${window.id}`, {
				paneId,
				type: "destroyed",
				canGoBack: false,
				canGoForward: false,
				zoomFactor: 1,
			});
		});
	}
}

export const paneViews = new PaneViews();
