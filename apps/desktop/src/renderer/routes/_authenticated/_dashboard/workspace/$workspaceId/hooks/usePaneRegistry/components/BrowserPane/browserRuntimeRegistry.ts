import { pointerPassthrough } from "renderer/lib/pointer-passthrough";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import { BROWSER_ZOOM } from "shared/constants";
import type { BrowserLoadError } from "shared/tabs-types";
import { sanitizeUrl } from "./sanitizeUrl";
import { isPaneCovered } from "./utils/paneCover";
import { selectWebviewsToUnload } from "./utils/selectWebviewsToUnload";
import {
	clippingAncestorRects,
	visibleClipPath,
} from "./utils/visibleClipPath";

/** Matches a panel drawn over the page; its browsers sit above it, below dialogs. */
const RAISED_LAYER_SELECTOR = "[data-browser-layer=raised]";
const RAISED_SNAPSHOT_Z = "31";
const RAISED_OVERLAY_Z = "32";

export interface BrowserRuntimeState {
	currentUrl: string;
	hasCommittedPage: boolean;
	pageTitle: string;
	faviconUrl: string | null;
	isLoading: boolean;
	error: BrowserLoadError | null;
	canGoBack: boolean;
	canGoForward: boolean;
	/**
	 * Chromium page zoom is per-origin, so navigation can change this factor.
	 * Pinch magnification transforms the embedded surface separately.
	 */
	zoomFactor: number;
}

export interface PersistableBrowserState {
	url: string;
	pageTitle: string;
	faviconUrl: string | null;
}

interface Box {
	top: number;
	left: number;
	width: number;
	height: number;
}

interface RegistryEntry {
	/**
	 * The page is a native view the main process owns, and a native view
	 * paints above the whole document. While host UI must draw over the pane
	 * the view moves away and this still image of the page takes its place.
	 */
	snapshot: HTMLImageElement;
	/** True while the snapshot stands in for the page. */
	covered: boolean;
	snapshotShown: boolean;
	coverToken: number;
	onCovered: (() => void) | null;
	/**
	 * A native view moves only by IPC, so it cannot follow a panel that slides
	 * on the compositor. While a panel moves, a page in it is drawn as a still
	 * in its placeholder (`panel`), and a page the panel crosses stays under
	 * its snapshot (`place`).
	 */
	held: "panel" | "place" | null;
	/** The holds on the page. It goes back to its view when the last one ends. */
	holders: Set<symbol>;
	/** True once the still in the placeholder has painted and the view left. */
	stillShown: boolean;
	/** The still in the placeholder, kept while its panel is closed. */
	still: string | null;
	stillToken: number;
	box: Box;
	clipped: boolean;
	lastPlacement: string;
	/**
	 * Host layer for pane UI that must cover the page (the design-mode
	 * composer, find bar, load-error and blank states), mirroring the pane's
	 * rect and visibility from a body-level container.
	 */
	overlay: HTMLDivElement;
	state: BrowserRuntimeState;
	onPersist: ((state: PersistableBrowserState) => void) | null;
	/** Asks the pane to close itself; fired when the guest closes itself. */
	onClose: (() => void) | null;
	/** Owning workspace — sent on register so the main process scopes pane ops. */
	workspaceId: string;
	webContentsId: number | null;
	placeholder: HTMLElement | null;
	resizeObserver: ResizeObserver | null;
	visible: boolean;
	/** Time of last use in ms, kept strictly increasing so ties never happen. */
	lastUsedAt: number;
}

// Each hidden webview is a full guest Chromium process. (SUPER-1545)
const HIDDEN_POOL = {
	budgetShare: 0.06,
	minLoaded: 3,
	maxLoaded: 20,
	idleMs: Number.POSITIVE_INFINITY,
};
const UNLOAD_SWEEP_INTERVAL_MS = 60_000;
const UNLOAD_INFO_TIMEOUT_MS = 5_000;

const EMPTY_STATE: BrowserRuntimeState = Object.freeze({
	currentUrl: "about:blank",
	hasCommittedPage: false,
	pageTitle: "",
	faviconUrl: null,
	isLoading: false,
	error: null,
	canGoBack: false,
	canGoForward: false,
	zoomFactor: 1,
});

const ROOT_CONTAINER_ID = "browser-runtime-root";
const BACKGROUND_SIZE = { width: 1280, height: 720 };
const SNAPSHOT_TIMEOUT_MS = 200;
const SNAPSHOT_REFRESH_MS = 400;
const UNCOVER_DELAY_MS = 80;

type ViewEvent = Parameters<
	NonNullable<
		Parameters<
			typeof electronTrpcClient.browser.onViewEvent.subscribe
		>[1]["onData"]
	>
>[0];

// A click in a page goes to its native view, so the document never sees the
// pointer event that an open menu closes on.
function dismissHostPopovers(): void {
	document.body.dispatchEvent(
		new PointerEvent("pointerdown", { bubbles: true }),
	);
}

const delay = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));
const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function overlaps(a: Box, b: Box): boolean {
	return (
		a.width > 0 &&
		a.height > 0 &&
		b.width > 0 &&
		b.height > 0 &&
		a.left < b.left + b.width &&
		b.left < a.left + a.width &&
		a.top < b.top + b.height &&
		b.top < a.top + a.height
	);
}

function paintStill(
	placeholder: HTMLElement,
	still: string,
	width: number,
	height: number,
): void {
	const { style } = placeholder;
	style.backgroundImage = `url("${still}")`;
	style.backgroundSize = `${width}px ${height}px`;
	style.backgroundRepeat = "no-repeat";
	style.backgroundPosition = "left top";
}

function clearStill(placeholder: HTMLElement): void {
	const { style } = placeholder;
	style.backgroundImage = "";
	style.backgroundSize = "";
	style.backgroundRepeat = "";
	style.backgroundPosition = "";
}

function withoutHash(url: string): string | null {
	try {
		const parsed = new URL(url);
		parsed.hash = "";
		return parsed.href;
	} catch {
		return null;
	}
}

export { BROWSER_ZOOM };

type BrowserZoomDirection = "in" | "out" | "reset";

type BrowserIpcClient = Pick<
	typeof electronTrpcClient,
	"browser" | "browserHistory"
>;

export class BrowserRuntimeRegistryImpl {
	private entries = new Map<string, RegistryEntry>();
	private listenersByPaneId = new Map<string, Set<() => void>>();
	private foundInPageListenersByPaneId = new Map<
		string,
		Set<(result: Electron.FoundInPageResult) => void>
	>();
	private lastStamp = 0;
	private pendingEviction: ReturnType<typeof setTimeout> | null = null;
	private sweeping = false;
	private sweepAgain = false;
	private rootContainer: HTMLDivElement | null = null;
	private globalListenersInstalled = false;
	private focusedPaneId: string | null = null;
	private coverCheckQueued = false;
	// Panes an agent is driving (live CDP session or in-flight capture, fed
	// by the main process). Parked presentable instead of hidden — a
	// visibility-hidden webview gets no compositor frames, so CDP
	// screenshots hang and input hit-testing goes stale — and exempt from
	// hidden-webview eviction so the guest isn't destroyed mid-session.
	private agentActivePaneIds = new Set<string>();

	private getListeners(paneId: string): Set<() => void> {
		let set = this.listenersByPaneId.get(paneId);
		if (!set) {
			set = new Set();
			this.listenersByPaneId.set(paneId, set);
		}
		return set;
	}

	private ensureRootContainer(): HTMLDivElement {
		if (this.rootContainer?.isConnected) {
			this.installGlobalListeners();
			return this.rootContainer;
		}
		const existing = document.getElementById(
			ROOT_CONTAINER_ID,
		) as HTMLDivElement | null;
		if (existing) {
			this.rootContainer = existing;
			this.installGlobalListeners();
			return existing;
		}
		// Not positioned, so it forms no stacking context and each webview can
		// be raised on its own over a panel that slides above the page.
		const root = document.createElement("div");
		root.id = ROOT_CONTAINER_ID;
		root.className = "ph-no-capture";
		root.style.width = "0";
		root.style.height = "0";
		root.style.pointerEvents = "none";
		document.body.appendChild(root);
		this.rootContainer = root;
		this.installGlobalListeners();
		return root;
	}

	constructor(private readonly ipc: BrowserIpcClient = electronTrpcClient) {
		// A native view takes the pointer ahead of the document, so it gives
		// way while a host gesture must cross the pane.
		pointerPassthrough.subscribe(() => this.syncAll());
	}

	private installGlobalListeners() {
		if (this.globalListenersInstalled) return;
		this.globalListenersInstalled = true;

		window.addEventListener("resize", () => {
			for (const [paneId, entry] of this.entries) {
				if (entry.placeholder) this.updateLayout(paneId, entry);
			}
		});

		// A scroll moves a placeholder without resizing it.
		document.addEventListener("scroll", () => this.relayout(), true);

		this.ipc.browser.onViewEvent.subscribe(undefined, {
			onStarted: () => {
				for (const paneId of this.entries.keys()) this.readViewState(paneId);
			},
			onData: (event: ViewEvent) => this.handleViewEvent(event),
		});

		new MutationObserver(() => this.queueCoverCheck()).observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["style", "class", "data-state", "hidden"],
		});
		setInterval(() => this.refreshSnapshots(), SNAPSHOT_REFRESH_MS);

		this.ipc.browser.onAgentActivePanes.subscribe(undefined, {
			onData: ({ paneIds }: { paneIds: string[] }) => {
				this.agentActivePaneIds = new Set(paneIds);
				this.syncAll();
				// A session ending can leave more hidden webviews than the budget
				// allows (they were exempt while attached) — sweep again.
				this.scheduleHiddenEviction();
			},
		});

		this.ipc.browser.onAgentUse.subscribe(undefined, {
			onData: ({ paneId }: { paneId: string }) => this.touch(paneId),
		});

		// Pages grow and go idle while nothing else triggers a sweep.
		setInterval(() => this.scheduleHiddenEviction(), UNLOAD_SWEEP_INTERVAL_MS);
	}

	private stamp(): number {
		this.lastStamp = Math.max(Date.now(), this.lastStamp + 1);
		return this.lastStamp;
	}

	private queueCoverCheck() {
		if (this.coverCheckQueued) return;
		this.coverCheckQueued = true;
		requestAnimationFrame(() => {
			this.coverCheckQueued = false;
			this.syncAll();
		});
	}

	private syncAll() {
		for (const [paneId, entry] of this.entries) this.sync(paneId, entry);
	}

	private isShown(entry: RegistryEntry): boolean {
		return (
			entry.visible &&
			entry.placeholder !== null &&
			getComputedStyle(entry.placeholder).visibility !== "hidden"
		);
	}

	private mustCover(entry: RegistryEntry): boolean {
		if (!entry.placeholder) return false;
		if (entry.held === "place") return true;
		if (pointerPassthrough.dragActive || entry.clipped) return true;
		if (entry.overlay.childElementCount > 0) return true;
		const roots = [this.rootContainer, document.querySelector("app")].filter(
			(root): root is HTMLDivElement => root !== null,
		);
		return isPaneCovered(document, entry.placeholder, entry.box, roots);
	}

	/**
	 * A pane can be mounted inside a closed sidebar, where its placeholder is
	 * hidden but a native view would still paint. A pane that is not shown is
	 * hidden so its page idles, except while an agent drives it: a hidden
	 * page presents no frames, so CDP screenshots hang and input hit-testing
	 * goes stale. That pane is parked off screen instead.
	 */
	private sync(paneId: string, entry: RegistryEntry): void {
		const shown = this.isShown(entry);
		entry.overlay.style.visibility =
			shown && entry.held !== "panel" ? "visible" : "hidden";
		if (entry.held === "panel") {
			this.place(paneId, entry);
			return;
		}
		if (!shown) {
			this.uncover(entry, 0);
		} else if (this.mustCover(entry)) {
			this.cover(paneId, entry);
		} else {
			this.uncover(entry, UNCOVER_DELAY_MS);
		}
		if (shown && entry.still) this.dropStill(entry);
		this.place(paneId, entry);
	}

	private place(paneId: string, entry: RegistryEntry): void {
		const shown = this.isShown(entry);
		const placement =
			shown && !entry.snapshotShown && !entry.stillShown
				? "shown"
				: shown || this.agentActivePaneIds.has(paneId)
					? "parked"
					: "hidden";
		const size = entry.placeholder ? entry.box : BACKGROUND_SIZE;
		const rect = {
			x: entry.box.left,
			y: entry.box.top,
			width: size.width,
			height: size.height,
		};
		const key = JSON.stringify([rect, placement]);
		if (key === entry.lastPlacement || entry.webContentsId === null) return;
		entry.lastPlacement = key;
		this.ipc.browser.placeView
			.mutate({ paneId, rect, placement })
			.catch((err) => {
				console.error("[browserRuntimeRegistry] placeView failed:", err);
			});
	}

	private cover(paneId: string, entry: RegistryEntry): void {
		if (entry.covered) return;
		entry.covered = true;
		const token = ++entry.coverToken;
		let shown = false;
		const show = () => {
			if (entry.coverToken !== token || shown) return;
			shown = true;
			entry.snapshot.style.visibility = "visible";
			// The view leaves only after the snapshot has painted under it.
			requestAnimationFrame(() =>
				requestAnimationFrame(() => {
					if (entry.coverToken !== token) return;
					entry.snapshotShown = true;
					this.place(paneId, entry);
					this.resolveCovered(entry);
				}),
			);
		};
		setTimeout(show, SNAPSHOT_TIMEOUT_MS);
		void this.takeSnapshot(paneId, entry).then(show, show);
	}

	private resolveCovered(entry: RegistryEntry): void {
		const onCovered = entry.onCovered;
		entry.onCovered = null;
		onCovered?.();
	}

	private uncover(entry: RegistryEntry, delayMs: number): void {
		if (!entry.covered) return;
		entry.covered = false;
		const token = ++entry.coverToken;
		entry.snapshotShown = false;
		this.resolveCovered(entry);
		const hide = () => {
			if (entry.coverToken === token) {
				entry.snapshot.style.visibility = "hidden";
			}
		};
		if (delayMs === 0) hide();
		else setTimeout(hide, delayMs);
	}

	private async takeSnapshot(
		paneId: string,
		entry: RegistryEntry,
	): Promise<void> {
		if (entry.webContentsId === null) return;
		const { dataUrl } = await this.ipc.browser.captureView.mutate({ paneId });
		if (!dataUrl) return;
		entry.snapshot.src = dataUrl;
		await entry.snapshot.decode().catch(() => {});
	}

	private refreshSnapshots() {
		for (const [paneId, entry] of this.entries) {
			if (entry.snapshotShown && this.isShown(entry)) {
				void this.takeSnapshot(paneId, entry).catch(() => {});
			}
		}
	}

	private updateLayout(paneId: string, entry: RegistryEntry) {
		if (!entry.placeholder || entry.held === "panel") return;
		const rect = entry.placeholder.getBoundingClientRect();
		const clipPath =
			entry.placeholder instanceof Element
				? visibleClipPath(rect, clippingAncestorRects(entry.placeholder))
				: "";
		const raised =
			entry.placeholder instanceof Element &&
			entry.placeholder.closest(RAISED_LAYER_SELECTOR) !== null;
		entry.box = {
			top: rect.top,
			left: rect.left,
			width: rect.width,
			height: rect.height,
		};
		entry.clipped = clipPath !== "";
		entry.snapshot.style.zIndex = raised ? RAISED_SNAPSHOT_Z : "";
		entry.overlay.style.zIndex = raised ? RAISED_OVERLAY_Z : "1";
		for (const style of [entry.snapshot.style, entry.overlay.style]) {
			style.top = `${rect.top}px`;
			style.left = `${rect.left}px`;
			// A pane that grows while a panel crosses it keeps its snapshot's size and clip.
			if (entry.held === "place" && style === entry.snapshot.style) continue;
			style.width = `${rect.width}px`;
			style.height = `${rect.height}px`;
			style.clipPath = clipPath;
		}
		this.sync(paneId, entry);
	}

	// The placeholder's ResizeObserver misses moves that do not resize it.
	relayout(): void {
		for (const [paneId, entry] of this.entries) {
			if (!entry.placeholder || !entry.visible) continue;
			this.updateLayout(paneId, entry);
		}
	}

	/**
	 * Holds pages while one panel moves. Before a move, a page inside `panel`
	 * is drawn as a still in its placeholder, which moves with the panel, and
	 * a page under `path` stays under its snapshot; `start` resolves once every
	 * page has given way. `end` gives each page back its view at its new place
	 * once no other move holds it.
	 */
	createHold() {
		const owner = Symbol("hold");
		return {
			start: (move: { panel: Element | null; path: Box }) =>
				this.hold(owner, move),
			layout: () => this.relayout(),
			end: () => this.release(owner),
		};
	}

	private hold(
		owner: symbol,
		{ panel, path }: { panel: Element | null; path: Box },
	): Promise<void> | undefined {
		const waits: Promise<void>[] = [];
		for (const [paneId, entry] of this.entries) {
			const { placeholder } = entry;
			if (!placeholder || !entry.visible) continue;
			const inPanel = panel?.contains(placeholder) === true;
			if (
				!inPanel &&
				!(
					this.isShown(entry) &&
					overlaps(placeholder.getBoundingClientRect(), path)
				)
			)
				continue;
			entry.holders.add(owner);
			if (entry.held) continue;
			const wait = inPanel
				? this.holdInPanel(paneId, entry, placeholder)
				: this.holdInPlace(paneId, entry);
			if (wait) waits.push(wait);
		}
		if (waits.length === 0) return undefined;
		return Promise.all(waits).then(() => {});
	}

	private release(owner: symbol): void {
		for (const entry of this.entries.values()) {
			if (!entry.holders.delete(owner) || entry.holders.size > 0) continue;
			entry.held = null;
			entry.stillShown = false;
			entry.stillToken++;
			this.resolveCovered(entry);
		}
		this.relayout();
	}

	private holdInPanel(
		paneId: string,
		entry: RegistryEntry,
		placeholder: HTMLElement,
	): Promise<void> | undefined {
		entry.held = "panel";
		entry.overlay.style.visibility = "hidden";
		if (!this.isShown(entry)) {
			entry.stillShown = true;
			this.uncover(entry, 0);
			return undefined;
		}
		const token = ++entry.stillToken;
		const isCurrent = () =>
			entry.stillToken === token && entry.held === "panel";
		const { width, height } = placeholder.getBoundingClientRect();
		return this.captureStill(paneId, entry).then(async (still) => {
			if (!isCurrent()) return;
			if (still) {
				paintStill(placeholder, still, width, height);
				entry.still = still;
				await nextFrame();
				await nextFrame();
				if (!isCurrent()) return;
			}
			entry.stillShown = true;
			this.uncover(entry, 0);
			this.place(paneId, entry);
		});
	}

	private holdInPlace(
		paneId: string,
		entry: RegistryEntry,
	): Promise<void> | undefined {
		entry.held = "place";
		if (entry.snapshotShown) return undefined;
		const covered = new Promise<void>((resolve) => {
			entry.onCovered = resolve;
		});
		this.sync(paneId, entry);
		return covered;
	}

	private async captureStill(
		paneId: string,
		entry: RegistryEntry,
	): Promise<string | null> {
		if (entry.webContentsId === null) return null;
		const capture = this.ipc.browser.captureView.mutate({ paneId }).then(
			({ dataUrl }) => dataUrl,
			() => null,
		);
		const dataUrl = await Promise.race([
			capture,
			delay(SNAPSHOT_TIMEOUT_MS).then(() => null),
		]);
		if (!dataUrl) return null;
		const image = new Image();
		image.src = dataUrl;
		await image.decode().catch(() => {});
		return dataUrl;
	}

	private dropStill(entry: RegistryEntry): void {
		const { placeholder } = entry;
		entry.still = null;
		const token = ++entry.stillToken;
		setTimeout(() => {
			if (entry.stillToken === token && placeholder) clearStill(placeholder);
		}, UNCOVER_DELAY_MS);
	}

	/** Host layer above the pane's page; null until the pane has attached. */
	getOverlayContainer(paneId: string): HTMLElement | null {
		return this.entries.get(paneId)?.overlay ?? null;
	}

	private notify(paneId: string) {
		const listeners = this.listenersByPaneId.get(paneId);
		if (!listeners) return;
		for (const listener of listeners) listener();
	}

	private notifyFoundInPage(
		paneId: string,
		result: Electron.FoundInPageResult,
	) {
		const listeners = this.foundInPageListenersByPaneId.get(paneId);
		if (!listeners) return;
		for (const listener of listeners) listener(result);
	}

	private setState(paneId: string, patch: Partial<BrowserRuntimeState>) {
		const entry = this.entries.get(paneId);
		if (!entry) return;
		let changed = false;
		for (const key in patch) {
			const k = key as keyof BrowserRuntimeState;
			if (entry.state[k] !== patch[k]) {
				changed = true;
				break;
			}
		}
		if (!changed) return;
		entry.state = { ...entry.state, ...patch };
		this.notify(paneId);
	}

	private createEntry(
		paneId: string,
		initialUrl: string,
		workspaceId: string,
	): RegistryEntry {
		const layer = <T extends HTMLElement>(element: T): T => {
			element.style.position = "fixed";
			element.style.top = "0";
			element.style.left = "0";
			element.style.width = "0";
			element.style.height = "0";
			element.style.pointerEvents = "none";
			element.style.visibility = "hidden";
			return element;
		};
		const snapshot = layer(document.createElement("img"));
		snapshot.alt = "";
		snapshot.draggable = false;
		// Click-through by default; whatever is portalled in opts back into
		// pointer events itself.
		const overlay = layer(document.createElement("div"));
		overlay.style.zIndex = "1";

		const entry: RegistryEntry = {
			snapshot,
			covered: false,
			snapshotShown: false,
			coverToken: 0,
			onCovered: null,
			held: null,
			holders: new Set(),
			stillShown: false,
			still: null,
			stillToken: 0,
			box: { top: 0, left: 0, ...BACKGROUND_SIZE },
			clipped: false,
			lastPlacement: "",
			overlay,
			state: { ...EMPTY_STATE, currentUrl: initialUrl },
			onPersist: null,
			onClose: null,
			workspaceId,
			webContentsId: null,
			placeholder: null,
			resizeObserver: null,
			visible: false,
			lastUsedAt: 0,
		};

		this.ipc.browser.createView
			.mutate({ paneId, url: sanitizeUrl(initialUrl), workspaceId })
			.then(({ webContentsId }) => {
				if (this.entries.get(paneId) !== entry) return;
				entry.webContentsId = webContentsId;
				if (entry.workspaceId !== workspaceId && webContentsId !== null) {
					this.ipc.browser.register
						.mutate({ paneId, webContentsId, workspaceId: entry.workspaceId })
						.catch((err) => {
							console.error(
								"[browserRuntimeRegistry] re-register failed:",
								err,
							);
						});
				}
				this.sync(paneId, entry);
				this.readViewState(paneId);
			})
			.catch((err) => {
				console.error("[browserRuntimeRegistry] createView failed:", err);
			});

		return entry;
	}

	// A page can commit before this window's event subscription is live.
	private readViewState(paneId: string) {
		this.ipc.browser.getViewState
			.query({ paneId })
			.then((view) => {
				if (!view?.url || view.url === "about:blank") return;
				if (this.getState(paneId).hasCommittedPage) return;
				this.setState(paneId, {
					currentUrl: view.url,
					hasCommittedPage: true,
					pageTitle: view.title === view.url ? "" : view.title,
					isLoading: view.isLoading,
					canGoBack: view.canGoBack,
					canGoForward: view.canGoForward,
					zoomFactor: view.zoomFactor,
				});
			})
			.catch(() => {});
	}

	private firePersist(entry: RegistryEntry) {
		entry.onPersist?.({
			url: entry.state.currentUrl,
			pageTitle: entry.state.pageTitle,
			faviconUrl: entry.state.faviconUrl,
		});
	}

	private upsertHistory(entry: RegistryEntry) {
		const { currentUrl, pageTitle, faviconUrl } = entry.state;
		if (!currentUrl || currentUrl === "about:blank") return;
		this.ipc.browserHistory.upsert
			.mutate({ url: currentUrl, title: pageTitle, faviconUrl })
			.catch((err) => {
				console.error("[browserRuntimeRegistry] upsert history:", err);
			});
	}

	// URL and title come from the events that carry them. The title resets
	// on each committed navigation and arrives through page-title-updated, so
	// a page with no <title> shows the pane's URL fallback instead of
	// Chromium's synthesized one.
	private handleViewEvent(event: ViewEvent) {
		const { paneId } = event;
		const entry = this.entries.get(paneId);
		if (!entry) return;
		const nav = {
			canGoBack: event.canGoBack,
			canGoForward: event.canGoForward,
			zoomFactor: event.zoomFactor,
		};
		switch (event.type) {
			case "focus":
				this.focusedPaneId = paneId;
				// As with a webview, the control that had the focus gives it up,
				// so a later focus on it is seen as a change.
				if (document.activeElement instanceof HTMLElement) {
					document.activeElement.blur();
				}
				if (pointerPassthrough.popoverActive) dismissHostPopovers();
				return;
			case "blur":
				if (this.focusedPaneId === paneId) this.focusedPaneId = null;
				return;
			// Also fires when an iframe starts to load, so the favicon resets
			// on did-navigate, which is main-frame only.
			case "did-start-loading":
				this.setState(paneId, { isLoading: true, error: null });
				return;
			case "did-stop-loading":
				this.setState(paneId, { isLoading: false, ...nav });
				this.upsertHistory(entry);
				this.firePersist(entry);
				return;
			case "did-navigate":
				this.setState(paneId, {
					currentUrl: event.url,
					hasCommittedPage: !!event.url && event.url !== "about:blank",
					pageTitle: "",
					faviconUrl: null,
					isLoading: false,
					...nav,
				});
				return;
			case "did-navigate-in-page":
				this.setState(paneId, { currentUrl: event.url, ...nav });
				return;
			case "page-title-updated":
				this.setState(paneId, { pageTitle: event.title });
				return;
			case "page-favicon-updated": {
				const favicon = event.favicons[0];
				if (!favicon || favicon === entry.state.faviconUrl) return;
				this.setState(paneId, { faviconUrl: favicon });
				this.upsertHistory(entry);
				this.firePersist(entry);
				return;
			}
			case "did-fail-load":
				if (event.errorCode === -3) return; // ERR_ABORTED
				// A failed main-frame load commits Chromium's error page without
				// a did-navigate, so the address comes from the failure itself.
				this.setState(paneId, {
					isLoading: false,
					currentUrl: event.validatedURL,
					pageTitle: "",
					faviconUrl: null,
					error: {
						code: event.errorCode,
						description: event.errorDescription,
						url: event.validatedURL,
					},
				});
				return;
			case "found-in-page":
				this.notifyFoundInPage(paneId, event.result);
				return;
			case "zoom-changed":
				this.setState(paneId, { zoomFactor: event.zoomFactor });
				return;
			// A page that calls `window.close()` (a sign-in flow finishing) is
			// gone for good, so the pane closes, as a browser closes a tab
			// whose page closed itself.
			case "destroyed": {
				const onClose = entry.onClose;
				this.destroy(paneId);
				onClose?.();
			}
		}
	}

	/** Create a guest without mounting or focusing its workspace route. */
	openBackground(
		paneId: string,
		url: string,
		workspaceId: string,
		onPersist: (state: PersistableBrowserState) => void,
	): RegistryEntry {
		const existing = this.entries.get(paneId);
		if (existing) return existing;
		const root = this.ensureRootContainer();
		const entry = this.createEntry(paneId, url, workspaceId);
		entry.onPersist = onPersist;
		entry.lastUsedAt = this.stamp();
		this.entries.set(paneId, entry);
		root.appendChild(entry.snapshot);
		root.appendChild(entry.overlay);
		this.scheduleHiddenEviction();
		return entry;
	}

	attach(
		paneId: string,
		placeholder: HTMLElement,
		initialUrl: string,
		workspaceId: string,
		onPersist: (state: PersistableBrowserState) => void,
		onClose: () => void,
	): void {
		const entry = this.openBackground(
			paneId,
			initialUrl,
			workspaceId,
			onPersist,
		);
		// A reused pane can move between workspaces (the attach effect keys on
		// workspaceId). Keep the registration's workspace current so main-side
		// pane scoping addresses it under the new workspace, not the old one.
		if (entry.workspaceId !== workspaceId) {
			entry.workspaceId = workspaceId;
			if (entry.webContentsId != null) {
				this.ipc.browser.register
					.mutate({
						paneId,
						webContentsId: entry.webContentsId,
						workspaceId,
					})
					.catch((err) => {
						console.error("[browserRuntimeRegistry] re-register failed:", err);
					});
			}
		}
		entry.onPersist = onPersist;
		entry.onClose = onClose;
		if (entry.placeholder !== placeholder) entry.still = null;
		entry.placeholder = placeholder;
		entry.visible = true;
		entry.lastUsedAt = this.stamp();

		entry.resizeObserver?.disconnect();
		const observer = new ResizeObserver(() => {
			this.updateLayout(paneId, entry);
		});
		// Its first notification places the page, after layout and before paint.
		observer.observe(placeholder);
		entry.resizeObserver = observer;
	}

	detach(paneId: string): void {
		const entry = this.entries.get(paneId);
		if (!entry) return;
		// Keep the persistence callback while hidden. A navigation can finish
		// after React detaches the pane; clearing it here would leave only the
		// previous URL to rebuild from if this webview is then LRU-evicted.
		entry.placeholder = null;
		entry.resizeObserver?.disconnect();
		entry.resizeObserver = null;
		entry.visible = false;
		this.sync(paneId, entry);
		entry.lastUsedAt = this.stamp();
		this.scheduleHiddenEviction();
	}

	/** Deferred so a pane-switch (detach then attach) re-adopts before the sweep counts. */
	private scheduleHiddenEviction() {
		if (this.pendingEviction !== null) return;
		this.pendingEviction = setTimeout(() => {
			this.pendingEviction = null;
			void this.evictExcessHiddenWebviews();
		}, 0);
	}

	private async evictExcessHiddenWebviews(): Promise<void> {
		if (this.sweeping) {
			this.sweepAgain = true;
			return;
		}
		const hidden = [...this.entries].filter(([, entry]) => !entry.visible);
		if (hidden.length === 0) return;
		this.sweeping = true;
		try {
			const info = await Promise.race([
				this.ipc.browser.getUnloadInfo.query({
					paneIds: hidden.map(([paneId]) => paneId),
				}),
				new Promise<null>((resolve) =>
					setTimeout(() => resolve(null), UNLOAD_INFO_TIMEOUT_MS),
				),
			]).catch((err) => {
				console.warn("[browserRuntimeRegistry] unload info failed:", err);
				return null;
			});
			const now = Date.now();
			const candidates = hidden.map(([paneId, entry]) => {
				const pane = info?.panes[paneId];
				return {
					paneId,
					lastUsedAt: entry.lastUsedAt,
					memoryKb: pane?.memoryKb ?? 0,
					keepLoaded:
						this.agentActivePaneIds.has(paneId) ||
						pane?.audible === true ||
						pane?.unsavedInput === true,
				};
			});
			const unload = selectWebviewsToUnload(candidates, {
				now,
				budgetKb: info
					? info.totalMemoryKb * HIDDEN_POOL.budgetShare
					: Number.POSITIVE_INFINITY,
				minLoaded: HIDDEN_POOL.minLoaded,
				maxLoaded: HIDDEN_POOL.maxLoaded,
				idleMs: HIDDEN_POOL.idleMs,
			});
			for (const paneId of unload) {
				const entry = this.entries.get(paneId);
				const seen = candidates.find((c) => c.paneId === paneId);
				// Shown or used while the info was on its way.
				if (!entry || entry.visible || entry.lastUsedAt !== seen?.lastUsedAt)
					continue;
				this.destroy(paneId);
			}
		} finally {
			this.sweeping = false;
			if (this.sweepAgain) {
				this.sweepAgain = false;
				this.scheduleHiddenEviction();
			}
		}
	}

	getWorkspaceId(paneId: string): string | null {
		return this.entries.get(paneId)?.workspaceId ?? null;
	}

	private touch(paneId: string): void {
		const entry = this.entries.get(paneId);
		if (entry) entry.lastUsedAt = this.stamp();
	}

	destroy(paneId: string): void {
		const entry = this.entries.get(paneId);
		if (!entry) return;
		entry.onPersist = null;
		entry.onClose = null;
		entry.resizeObserver?.disconnect();
		entry.snapshot.remove();
		entry.overlay.remove();
		this.entries.delete(paneId);
		if (this.focusedPaneId === paneId) this.focusedPaneId = null;
		this.listenersByPaneId.delete(paneId);
		this.foundInPageListenersByPaneId.delete(paneId);
		this.ipc.browser.unregister.mutate({ paneId }).catch((err) => {
			console.error(
				`[browserRuntimeRegistry] unregister failed for ${paneId}:`,
				err,
			);
		});
	}

	private call(paneId: string, request: () => Promise<unknown>): void {
		if (!this.entries.has(paneId)) return;
		request().catch((err) => {
			console.error("[browserRuntimeRegistry] view call failed:", err);
		});
	}

	navigate(paneId: string, url: string): void {
		this.call(paneId, () =>
			this.ipc.browser.navigate.mutate({ paneId, url: sanitizeUrl(url) }),
		);
	}

	goBack(paneId: string): void {
		this.call(paneId, () => this.ipc.browser.goBack.mutate({ paneId }));
	}

	goForward(paneId: string): void {
		this.call(paneId, () => this.ipc.browser.goForward.mutate({ paneId }));
	}

	focus(paneId: string): void {
		this.call(paneId, () => this.ipc.browser.focusView.mutate({ paneId }));
	}

	reload(paneId: string): void {
		this.call(paneId, () => this.ipc.browser.reload.mutate({ paneId }));
	}

	/** A visible pane that finished loading `url`, for a link preview to reuse. */
	findOpenPage(url: string): { paneId: string; title: string } | null {
		const target = withoutHash(url);
		if (!target) return null;
		for (const [paneId, entry] of this.entries) {
			const { currentUrl, isLoading, error, pageTitle } = entry.state;
			if (
				entry.visible &&
				entry.webContentsId !== null &&
				!isLoading &&
				!error &&
				withoutHash(currentUrl) === target
			) {
				return { paneId, title: pageTitle };
			}
		}
		return null;
	}

	getState(paneId: string): BrowserRuntimeState {
		return this.entries.get(paneId)?.state ?? EMPTY_STATE;
	}

	onStateChange(paneId: string, listener: () => void): () => void {
		const listeners = this.getListeners(paneId);
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}

	/** Starts (or continues) a find-in-page search; empty text clears it. */
	findInPage(
		paneId: string,
		text: string,
		options?: Electron.FindInPageOptions,
	): void {
		if (!text) {
			this.stopFindInPage(paneId, "clearSelection");
			return;
		}
		this.call(paneId, () =>
			this.ipc.browser.findInPage.mutate({
				paneId,
				text,
				forward: options?.forward,
				findNext: options?.findNext,
				matchCase: options?.matchCase,
			}),
		);
	}

	stopFindInPage(
		paneId: string,
		action: "clearSelection" | "keepSelection" | "activateSelection",
	): void {
		this.call(paneId, () =>
			this.ipc.browser.stopFindInPage.mutate({ paneId, action }),
		);
	}

	onFoundInPage(
		paneId: string,
		listener: (result: Electron.FoundInPageResult) => void,
	): () => void {
		let set = this.foundInPageListenersByPaneId.get(paneId);
		if (!set) {
			set = new Set();
			this.foundInPageListenersByPaneId.set(paneId, set);
		}
		set.add(listener);
		return () => {
			set.delete(listener);
		};
	}

	print(paneId: string): void {
		this.call(paneId, () => this.ipc.browser.print.mutate({ paneId }));
	}

	setZoomFactor(paneId: string, factor: number): void {
		if (!this.entries.has(paneId)) return;
		const clamped = Math.min(
			BROWSER_ZOOM.max,
			Math.max(BROWSER_ZOOM.min, factor),
		);
		this.call(paneId, () =>
			this.ipc.browser.setZoomFactor.mutate({ paneId, factor: clamped }),
		);
		this.setState(paneId, { zoomFactor: clamped });
	}

	stepZoom(paneId: string, direction: BrowserZoomDirection): void {
		if (direction === "reset") {
			this.setZoomFactor(paneId, 1);
			return;
		}
		this.call(paneId, async () => {
			const { factor } = await this.ipc.browser.stepZoomFactor.mutate({
				paneId,
				direction,
			});
			if (factor !== null) this.setState(paneId, { zoomFactor: factor });
		});
	}

	/** The pane whose page has keyboard focus, if any. */
	getFocusedPaneId(): string | null {
		return this.focusedPaneId;
	}
}

export const browserRuntimeRegistry: BrowserRuntimeRegistryImpl =
	(import.meta.hot?.data?.browserRegistry as
		| BrowserRuntimeRegistryImpl
		| undefined) ?? new BrowserRuntimeRegistryImpl();

if (import.meta.hot) {
	import.meta.hot.data.browserRegistry = browserRuntimeRegistry;
}
