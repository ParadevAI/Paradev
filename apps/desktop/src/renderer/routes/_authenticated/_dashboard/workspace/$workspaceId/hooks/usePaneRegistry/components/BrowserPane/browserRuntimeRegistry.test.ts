import { afterAll, describe, expect, mock, spyOn, test } from "bun:test";
import {
	pointerPassthrough,
	popoverSource,
	RESIZE_SOURCE,
} from "renderer/lib/pointer-passthrough";
import { BrowserRuntimeRegistryImpl } from "./browserRuntimeRegistry";

const unregister = mock(async () => ({ success: true }));

const GB = 1024 * 1024;
type UnloadInfoPane = {
	memoryKb: number;
	audible: boolean;
	unsavedInput: boolean;
};
let paneInfo: Record<string, Partial<UnloadInfoPane>> = {};
let beforeUnloadInfo = () => {};
async function unloadInfo({ paneIds }: { paneIds: string[] }) {
	beforeUnloadInfo();
	return {
		totalMemoryKb: 16 * GB,
		panes: Object.fromEntries(
			paneIds.map((id) => [
				id,
				{ memoryKb: GB, audible: false, unsavedInput: false, ...paneInfo[id] },
			]),
		),
	};
}

type Placement = {
	paneId: string;
	rect: { x: number; y: number; width: number; height: number };
	placement: "shown" | "parked" | "hidden";
};
const placements: Placement[] = [];
const captures: string[] = [];
let capturedPage: string | null = null;
let nextWebContentsId = 100;
let sendViewEvent: (event: Record<string, unknown>) => void = () => {};
let setAgentActive: (paneIds: string[]) => void = () => {};
const navigate = mock(async (_input: { paneId: string; url: string }) => ({
	success: true,
}));
const ok = async () => ({ success: true });
let mainZoomFactor = 1;

const browserRuntimeRegistry = new BrowserRuntimeRegistryImpl({
	browser: {
		register: { mutate: ok },
		navigate: { mutate: navigate },
		unregister: { mutate: unregister },
		createView: {
			mutate: async () => ({ webContentsId: nextWebContentsId++ }),
		},
		placeView: {
			mutate: async (input: Placement) => {
				placements.push(input);
			},
		},
		captureView: {
			mutate: async ({ paneId }: { paneId: string }) => {
				captures.push(paneId);
				return { dataUrl: capturedPage };
			},
		},
		getViewState: { query: async () => null },
		stepZoomFactor: { mutate: async () => ({ factor: mainZoomFactor }) },
		onViewEvent: {
			subscribe: (
				_input: undefined,
				handlers: { onData: (event: Record<string, unknown>) => void },
			) => {
				sendViewEvent = handlers.onData;
				return { unsubscribe: () => {} };
			},
		},
		onAgentActivePanes: {
			subscribe: (
				_input: undefined,
				handlers: { onData: (data: { paneIds: string[] }) => void },
			) => {
				setAgentActive = (paneIds) => handlers.onData({ paneIds });
				return { unsubscribe: () => {} };
			},
		},
		onAgentUse: { subscribe: () => ({ unsubscribe: () => {} }) },
		getUnloadInfo: {
			query: (input: { paneIds: string[] }) => unloadInfo(input),
		},
	},
	browserHistory: {
		upsert: { mutate: ok },
	},
} as unknown as ConstructorParameters<typeof BrowserRuntimeRegistryImpl>[0]);

// happy-dom has no layout, so nothing is ever drawn over a pane.
const elementFromPoint = document.elementFromPoint;
document.elementFromPoint = () => null;
afterAll(() => {
	document.elementFromPoint = elementFromPoint;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
const lastPlacement = (paneId: string) =>
	placements.findLast((placement) => placement.paneId === paneId);
const viewEvent = (paneId: string, event: Record<string, unknown>) =>
	sendViewEvent({
		paneId,
		canGoBack: false,
		canGoForward: false,
		zoomFactor: 1,
		...event,
	});

const appRoot = document.body.appendChild(document.createElement("app"));
appRoot.getBoundingClientRect = () =>
	({ top: 0, left: 0, width: 4000, height: 4000 }) as DOMRect;

function placeholderAt(rect: {
	top: number;
	left: number;
	width: number;
	height: number;
}) {
	const placeholder = document.createElement("div");
	placeholder.getBoundingClientRect = () => rect as DOMRect;
	appRoot.append(placeholder);
	return placeholder;
}

const hiddenEntry = (lastUsedAt: number) => ({
	snapshot: { remove: () => {}, style: { visibility: "hidden" } },
	overlay: { remove: () => {}, style: { visibility: "hidden" } },
	state: {},
	onPersist: null,
	webContentsId: null,
	placeholder: null,
	resizeObserver: null,
	visible: false,
	lastUsedAt,
});

describe("browserRuntimeRegistry hidden page eviction", () => {
	const registryInternals = browserRuntimeRegistry as unknown as {
		entries: Map<string, ReturnType<typeof hiddenEntry>>;
		agentActivePaneIds: Set<string>;
		evictExcessHiddenWebviews: () => Promise<void>;
		touch: (paneId: string) => void;
	};
	// Hidden 1 GB pages, oldest first, on a 16 GB machine: the budget is under 1 GB.
	async function sweep(
		pages: { id: string }[],
		setup: () => void = () => {},
	): Promise<string[]> {
		const now = Date.now();
		for (const [i, page] of pages.entries()) {
			registryInternals.entries.set(
				page.id,
				hiddenEntry(now - (pages.length - i)),
			);
		}
		setup();
		try {
			await registryInternals.evictExcessHiddenWebviews();
			return pages
				.map((page) => page.id)
				.filter((id) => !registryInternals.entries.has(id));
		} finally {
			for (const page of pages) registryInternals.entries.delete(page.id);
			registryInternals.agentActivePaneIds = new Set();
			paneInfo = {};
			beforeUnloadInfo = () => {};
		}
	}

	test("over budget, pages an agent drives, that play audio, or hold unsaved input stay loaded", async () => {
		const unloaded = await sweep(
			["driven", "audio", "form", "p4", "p5", "p6", "p7", "p8"].map((id) => ({
				id,
			})),
			() => {
				registryInternals.agentActivePaneIds = new Set(["driven"]);
				paneInfo = { audio: { audible: true }, form: { unsavedInput: true } };
			},
		);
		expect(unloaded).toEqual(["p4", "p5"]);
	});

	test("a page an agent uses while the sweep waits on main stays loaded", async () => {
		const unloaded = await sweep(
			["p1", "p2", "p3", "p4", "p5"].map((id) => ({ id })),
			() => {
				beforeUnloadInfo = () => registryInternals.touch("p1");
			},
		);
		expect(unloaded).toEqual(["p2", "p3"]);
	});

	test("a page shown while the sweep waits on main stays loaded", async () => {
		const unloaded = await sweep(
			["p1", "p2", "p3", "p4", "p5"].map((id) => ({ id })),
			() => {
				beforeUnloadInfo = () => {
					const entry = registryInternals.entries.get("p1");
					if (entry) entry.visible = true;
				};
			},
		);
		expect(unloaded).toEqual(["p2"]);
	});

	test("surfaces BrowserManager unregister failures", async () => {
		const paneId = "unregister-failure-pane";
		const failure = new Error("unregister failed");
		unregister.mockImplementationOnce(() => Promise.reject(failure));
		const errorSpy = spyOn(console, "error").mockImplementation(() => {});
		registryInternals.entries.set(paneId, hiddenEntry(1));

		try {
			browserRuntimeRegistry.destroy(paneId);
			await Promise.resolve();

			expect(errorSpy).toHaveBeenCalledWith(
				`[browserRuntimeRegistry] unregister failed for ${paneId}:`,
				failure,
			);
		} finally {
			errorSpy.mockRestore();
		}
	});
});

describe("browserRuntimeRegistry view placement", () => {
	const open = (paneId: string) =>
		browserRuntimeRegistry.openBackground(
			paneId,
			"https://example.com",
			"workspace-1",
			() => {},
		);
	const attach = (paneId: string, placeholder: HTMLElement) =>
		browserRuntimeRegistry.attach(
			paneId,
			placeholder,
			"https://example.com",
			"workspace-1",
			() => {},
			() => {},
		);

	test("a pane opened in the background is hidden with a usable viewport", async () => {
		open("background-pane");
		try {
			await settle();
			expect(lastPlacement("background-pane")).toEqual({
				paneId: "background-pane",
				rect: { x: 0, y: 0, width: 1280, height: 720 },
				placement: "hidden",
			});
		} finally {
			browserRuntimeRegistry.destroy("background-pane");
		}
	});

	test("a hidden pane an agent drives is parked so its page keeps rendering", async () => {
		open("agent-pane");
		try {
			await settle();
			setAgentActive(["agent-pane"]);
			expect(lastPlacement("agent-pane")?.placement).toBe("parked");
			setAgentActive([]);
			expect(lastPlacement("agent-pane")?.placement).toBe("hidden");
		} finally {
			browserRuntimeRegistry.destroy("agent-pane");
		}
	});

	test("a shown pane takes its placeholder rect, and hides again on detach", async () => {
		const placeholder = placeholderAt({
			top: 40,
			left: 300,
			width: 800,
			height: 600,
		});
		attach("shown-pane", placeholder);
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			expect(lastPlacement("shown-pane")).toEqual({
				paneId: "shown-pane",
				rect: { x: 300, y: 40, width: 800, height: 600 },
				placement: "shown",
			});
			expect(
				browserRuntimeRegistry.getOverlayContainer("shown-pane")?.style
					.visibility,
			).toBe("visible");

			browserRuntimeRegistry.detach("shown-pane");
			expect(lastPlacement("shown-pane")?.placement).toBe("hidden");
			expect(
				browserRuntimeRegistry.getOverlayContainer("shown-pane")?.style
					.visibility,
			).toBe("hidden");
		} finally {
			browserRuntimeRegistry.destroy("shown-pane");
			placeholder.remove();
		}
	});

	test("a pane inside a hidden sidebar stays hidden", async () => {
		const sidebar = document.createElement("div");
		sidebar.style.visibility = "hidden";
		const placeholder = sidebar.appendChild(document.createElement("div"));
		document.body.append(sidebar);
		attach("sidebar-pane", placeholder);
		try {
			await settle();
			expect(lastPlacement("sidebar-pane")?.placement).toBe("hidden");
		} finally {
			browserRuntimeRegistry.destroy("sidebar-pane");
			sidebar.remove();
		}
	});

	test("a drag over the pane swaps the page for its snapshot", async () => {
		const placeholder = placeholderAt({
			top: 0,
			left: 0,
			width: 800,
			height: 600,
		});
		attach("gesture-pane", placeholder);
		const root = document.documentElement;
		const toggleAttribute = root.toggleAttribute;
		root.toggleAttribute = () => false;
		const snapshot = (
			browserRuntimeRegistry as unknown as {
				entries: Map<string, { snapshot: HTMLImageElement }>;
			}
		).entries.get("gesture-pane")?.snapshot;
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			pointerPassthrough.set("test-gesture", true);
			await settle();
			expect(captures).toContain("gesture-pane");
			expect(snapshot?.style.visibility).toBe("visible");
			expect(lastPlacement("gesture-pane")?.placement).toBe("parked");

			pointerPassthrough.set("test-gesture", false);
			expect(lastPlacement("gesture-pane")?.placement).toBe("shown");
		} finally {
			pointerPassthrough.set("test-gesture", false);
			root.toggleAttribute = toggleAttribute;
			browserRuntimeRegistry.destroy("gesture-pane");
			placeholder.remove();
		}
	});

	test("a split resize leaves the page live", async () => {
		const placeholder = placeholderAt({
			top: 0,
			left: 0,
			width: 800,
			height: 600,
		});
		attach("resize-pane", placeholder);
		const root = document.documentElement;
		const toggleAttribute = root.toggleAttribute;
		root.toggleAttribute = () => false;
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			pointerPassthrough.set(RESIZE_SOURCE, true);
			await settle();
			expect(lastPlacement("resize-pane")?.placement).toBe("shown");
		} finally {
			pointerPassthrough.set(RESIZE_SOURCE, false);
			root.toggleAttribute = toggleAttribute;
			browserRuntimeRegistry.destroy("resize-pane");
			placeholder.remove();
		}
	});

	test("a zoom that the main process made reaches the pane state", () => {
		open("wheel-zoom-pane");
		try {
			viewEvent("wheel-zoom-pane", { type: "zoom-changed", zoomFactor: 1.2 });
			expect(
				browserRuntimeRegistry.getState("wheel-zoom-pane").zoomFactor,
			).toBe(1.2);
		} finally {
			browserRuntimeRegistry.destroy("wheel-zoom-pane");
		}
	});

	test("an open menu leaves a pane it does not overlap live, and a click in that page closes it", async () => {
		const placeholder = placeholderAt({
			top: 0,
			left: 0,
			width: 800,
			height: 600,
		});
		attach("menu-pane", placeholder);
		const root = document.documentElement;
		const toggleAttribute = root.toggleAttribute;
		root.toggleAttribute = () => false;
		const source = popoverSource("test-menu");
		let dismissals = 0;
		const onPointerDown = () => dismissals++;
		document.addEventListener("pointerdown", onPointerDown);
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			pointerPassthrough.set(source, true);
			await settle();
			expect(lastPlacement("menu-pane")?.placement).toBe("shown");

			viewEvent("menu-pane", { type: "focus" });
			expect(dismissals).toBe(1);
		} finally {
			document.removeEventListener("pointerdown", onPointerDown);
			pointerPassthrough.set(source, false);
			root.toggleAttribute = toggleAttribute;
			browserRuntimeRegistry.destroy("menu-pane");
			placeholder.remove();
		}
	});

	test("a zoom step takes the factor that the main process applied", async () => {
		const placeholder = placeholderAt({
			top: 0,
			left: 0,
			width: 800,
			height: 600,
		});
		attach("zoom-pane", placeholder);
		try {
			mainZoomFactor = 1.3;
			browserRuntimeRegistry.stepZoom("zoom-pane", "in");
			await settle();
			expect(browserRuntimeRegistry.getState("zoom-pane").zoomFactor).toBe(1.3);
		} finally {
			mainZoomFactor = 1;
			browserRuntimeRegistry.destroy("zoom-pane");
			placeholder.remove();
		}
	});

	test("pane UI drawn over the page swaps the page for its snapshot", async () => {
		const placeholder = placeholderAt({
			top: 0,
			left: 0,
			width: 800,
			height: 600,
		});
		attach("overlay-pane", placeholder);
		try {
			await settle();
			browserRuntimeRegistry
				.getOverlayContainer("overlay-pane")
				?.append(document.createElement("div"));
			browserRuntimeRegistry.relayout();
			await settle();
			expect(lastPlacement("overlay-pane")?.placement).toBe("parked");
		} finally {
			browserRuntimeRegistry.destroy("overlay-pane");
			placeholder.remove();
		}
	});

	test("a page in a moving panel is drawn in the panel, and its view comes back at the new place on release", async () => {
		const panel = appRoot.appendChild(document.createElement("div"));
		panel.getBoundingClientRect = appRoot.getBoundingClientRect;
		const placeholder = panel.appendChild(document.createElement("div"));
		let rect = { top: 0, left: 1200, width: 600, height: 800 };
		placeholder.getBoundingClientRect = () => rect as DOMRect;
		attach("moving-pane", placeholder);
		capturedPage = "data:image/jpeg;base64,AAAA";
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			const hold = browserRuntimeRegistry.createHold();
			await hold.start({
				panel,
				path: { top: 0, left: 1200, width: 600, height: 800 },
			});
			expect(placeholder.style.backgroundImage).toContain(capturedPage);
			expect(placeholder.style.backgroundSize).toBe("600px 800px");
			expect(lastPlacement("moving-pane")?.placement).toBe("parked");
			expect(
				browserRuntimeRegistry.getOverlayContainer("moving-pane")?.style
					.visibility,
			).toBe("hidden");

			rect = { top: 0, left: 1500, width: 600, height: 800 };
			hold.layout();
			expect(lastPlacement("moving-pane")?.placement).toBe("parked");

			hold.end();
			expect(lastPlacement("moving-pane")).toEqual({
				paneId: "moving-pane",
				rect: { x: 1500, y: 0, width: 600, height: 800 },
				placement: "shown",
			});
			await new Promise((resolve) => setTimeout(resolve, 120));
			expect(placeholder.style.backgroundImage).toBe("");
		} finally {
			capturedPage = null;
			browserRuntimeRegistry.destroy("moving-pane");
			panel.remove();
		}
	});

	test("a page a moving panel crosses stays under its snapshot until release, and one it misses stays live", async () => {
		const crossed = placeholderAt({
			top: 0,
			left: 0,
			width: 1400,
			height: 800,
		});
		const missed = placeholderAt({ top: 0, left: 0, width: 400, height: 800 });
		attach("crossed-pane", crossed);
		attach("missed-pane", missed);
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			const hold = browserRuntimeRegistry.createHold();
			await hold.start({
				panel: null,
				path: { top: 0, left: 1200, width: 600, height: 800 },
			});
			expect(lastPlacement("crossed-pane")?.placement).toBe("parked");
			expect(lastPlacement("missed-pane")?.placement).toBe("shown");

			hold.end();
			expect(lastPlacement("crossed-pane")?.placement).toBe("shown");
		} finally {
			browserRuntimeRegistry.destroy("crossed-pane");
			browserRuntimeRegistry.destroy("missed-pane");
			crossed.remove();
			missed.remove();
		}
	});

	test("a page beside a closing panel's path, which grows into it, stays under its snapshot", async () => {
		const beside = placeholderAt({ top: 0, left: 0, width: 1200, height: 800 });
		attach("beside-pane", beside);
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			const hold = browserRuntimeRegistry.createHold();
			await hold.start({
				panel: null,
				path: { top: 0, left: 1200, width: 600, height: 800 },
			});
			expect(lastPlacement("beside-pane")?.placement).toBe("parked");
			hold.end();
			expect(lastPlacement("beside-pane")?.placement).toBe("shown");
		} finally {
			browserRuntimeRegistry.destroy("beside-pane");
			beside.remove();
		}
	});

	test("a page that two moving panels cross gets its view back only when both have ended", async () => {
		const crossed = placeholderAt({
			top: 0,
			left: 0,
			width: 1400,
			height: 800,
		});
		attach("twice-crossed-pane", crossed);
		try {
			await settle();
			browserRuntimeRegistry.relayout();
			const right = browserRuntimeRegistry.createHold();
			const left = browserRuntimeRegistry.createHold();
			await right.start({
				panel: null,
				path: { top: 0, left: 1200, width: 600, height: 800 },
			});
			await left.start({
				panel: null,
				path: { top: 0, left: 0, width: 300, height: 800 },
			});

			left.end();
			expect(lastPlacement("twice-crossed-pane")?.placement).toBe("parked");
			right.end();
			expect(lastPlacement("twice-crossed-pane")?.placement).toBe("shown");
		} finally {
			browserRuntimeRegistry.destroy("twice-crossed-pane");
			crossed.remove();
		}
	});

	test("reports no overlay for an unknown pane", () => {
		expect(browserRuntimeRegistry.getOverlayContainer("missing")).toBeNull();
	});
});

describe("browserRuntimeRegistry page events", () => {
	const open = (paneId: string, onClose: () => void = () => {}) => {
		const persisted: string[] = [];
		const placeholder = placeholderAt({ top: 0, left: 0, width: 1, height: 1 });
		browserRuntimeRegistry.attach(
			paneId,
			placeholder,
			"http://localhost:3000",
			"workspace-1",
			(state) => persisted.push(state.url),
			onClose,
		);
		return { persisted, placeholder };
	};

	test("shows a pending address until the requested load completes", async () => {
		const paneId = "pending-address";
		const { placeholder } = open(paneId);
		const pending = Promise.withResolvers<{ success: boolean }>();
		navigate.mockImplementationOnce(() => pending.promise);
		try {
			browserRuntimeRegistry.navigate(paneId, "localhost:4000/slow");
			expect(navigate).toHaveBeenCalledWith({
				paneId,
				url: "http://localhost:4000/slow",
			});
			expect(browserRuntimeRegistry.getState(paneId)).toMatchObject({
				currentUrl: "http://localhost:3000",
				pendingUrl: "http://localhost:4000/slow",
			});
			viewEvent(paneId, {
				type: "did-navigate",
				url: "http://localhost:4000/redirected",
			});
			pending.resolve({ success: true });
			await settle();
			expect(browserRuntimeRegistry.getState(paneId)).toMatchObject({
				currentUrl: "http://localhost:4000/redirected",
				pendingUrl: null,
			});
		} finally {
			pending.resolve({ success: true });
			await pending.promise;
			browserRuntimeRegistry.destroy(paneId);
			placeholder.remove();
		}
	});

	test("an aborted navigation does not clear the next request", async () => {
		const paneId = "aborted-address";
		const { placeholder } = open(paneId);
		const first = Promise.withResolvers<{ success: boolean }>();
		const second = Promise.withResolvers<{ success: boolean }>();
		navigate
			.mockImplementationOnce(() => first.promise)
			.mockImplementationOnce(() => second.promise);
		const log = spyOn(console, "error").mockImplementation(() => {});
		try {
			browserRuntimeRegistry.navigate(paneId, "localhost:4000/slow");
			browserRuntimeRegistry.navigate(paneId, "localhost:4000/slow");
			first.reject(new Error("ERR_ABORTED"));
			await settle();
			expect(browserRuntimeRegistry.getState(paneId).pendingUrl).toBe(
				"http://localhost:4000/slow",
			);
			second.reject(new Error("ERR_ABORTED"));
			await settle();
			expect(browserRuntimeRegistry.getState(paneId)).toMatchObject({
				currentUrl: "http://localhost:3000",
				pendingUrl: null,
			});
		} finally {
			first.resolve({ success: true });
			second.resolve({ success: true });
			await Promise.allSettled([first.promise, second.promise]);
			log.mockRestore();
			browserRuntimeRegistry.destroy(paneId);
			placeholder.remove();
		}
	});

	test("late native events do not hide a newer pending address", async () => {
		const paneId = "pending-replacement";
		const { placeholder } = open(paneId);
		const first = Promise.withResolvers<{ success: boolean }>();
		const second = Promise.withResolvers<{ success: boolean }>();
		navigate
			.mockImplementationOnce(() => first.promise)
			.mockImplementationOnce(() => second.promise);
		try {
			browserRuntimeRegistry.navigate(paneId, "localhost:4000/old");
			browserRuntimeRegistry.navigate(paneId, "localhost:4000/new");
			viewEvent(paneId, {
				type: "did-navigate",
				url: "http://localhost:4000/old",
			});
			expect(browserRuntimeRegistry.getState(paneId).pendingUrl).toBe(
				"http://localhost:4000/new",
			);
			viewEvent(paneId, {
				type: "did-fail-load",
				errorCode: -105,
				errorDescription: "failed",
				validatedURL: "http://localhost:4000/old",
			});
			expect(browserRuntimeRegistry.getState(paneId).pendingUrl).toBe(
				"http://localhost:4000/new",
			);
			viewEvent(paneId, {
				type: "did-navigate",
				url: "http://localhost:4000/final",
			});
			second.resolve({ success: true });
			await settle();
			expect(browserRuntimeRegistry.getState(paneId)).toMatchObject({
				currentUrl: "http://localhost:4000/final",
				pendingUrl: null,
			});
		} finally {
			first.resolve({ success: true });
			second.resolve({ success: true });
			await Promise.allSettled([first.promise, second.promise]);
			browserRuntimeRegistry.destroy(paneId);
			placeholder.remove();
		}
	});

	test("tracks the URL, title and history from events and persists when loading stops", () => {
		const { persisted, placeholder } = open("events-pane");
		try {
			expect(
				browserRuntimeRegistry.getState("events-pane").hasCommittedPage,
			).toBe(false);
			viewEvent("events-pane", { type: "did-start-loading" });
			viewEvent("events-pane", {
				type: "did-navigate",
				url: "https://example.com/next",
				canGoBack: true,
			});
			viewEvent("events-pane", { type: "page-title-updated", title: "Next" });
			viewEvent("events-pane", { type: "did-stop-loading", canGoBack: true });

			expect(browserRuntimeRegistry.getState("events-pane")).toMatchObject({
				currentUrl: "https://example.com/next",
				hasCommittedPage: true,
				pageTitle: "Next",
				isLoading: false,
				canGoBack: true,
			});
			expect(persisted).toEqual(["https://example.com/next"]);
		} finally {
			browserRuntimeRegistry.destroy("events-pane");
			placeholder.remove();
		}
	});

	test("a new document or a failed load drops the favicon and title", () => {
		const { placeholder } = open("favicon-pane");
		try {
			viewEvent("favicon-pane", {
				type: "did-navigate",
				url: "https://a.test/",
			});
			viewEvent("favicon-pane", {
				type: "page-favicon-updated",
				favicons: ["https://a.test/icon.png"],
			});
			expect(browserRuntimeRegistry.getState("favicon-pane").faviconUrl).toBe(
				"https://a.test/icon.png",
			);

			viewEvent("favicon-pane", {
				type: "did-fail-load",
				errorCode: -105,
				errorDescription: "ERR_NAME_NOT_RESOLVED",
				validatedURL: "https://missing.test/",
			});
			expect(browserRuntimeRegistry.getState("favicon-pane")).toMatchObject({
				currentUrl: "https://missing.test/",
				faviconUrl: null,
				error: { code: -105, url: "https://missing.test/" },
			});
		} finally {
			browserRuntimeRegistry.destroy("favicon-pane");
			placeholder.remove();
		}
	});

	test("an aborted load is not an error", () => {
		const { placeholder } = open("aborted-pane");
		try {
			viewEvent("aborted-pane", {
				type: "did-fail-load",
				errorCode: -3,
				errorDescription: "ERR_ABORTED",
				validatedURL: "https://a.test/",
			});
			expect(browserRuntimeRegistry.getState("aborted-pane").error).toBeNull();
		} finally {
			browserRuntimeRegistry.destroy("aborted-pane");
			placeholder.remove();
		}
	});

	test("a page that closes itself closes its pane", () => {
		const onClose = mock(() => {});
		const { placeholder } = open("closed-pane", onClose);
		try {
			viewEvent("closed-pane", { type: "destroyed" });
			expect(onClose).toHaveBeenCalledTimes(1);
			expect(
				browserRuntimeRegistry.getOverlayContainer("closed-pane"),
			).toBeNull();
		} finally {
			placeholder.remove();
		}
	});

	test("zoom shortcuts go to the pane whose page has keyboard focus", () => {
		const { placeholder } = open("focused-pane");
		try {
			viewEvent("focused-pane", { type: "focus" });
			expect(browserRuntimeRegistry.getFocusedPaneId()).toBe("focused-pane");
			viewEvent("focused-pane", { type: "blur" });
			expect(browserRuntimeRegistry.getFocusedPaneId()).toBeNull();
		} finally {
			browserRuntimeRegistry.destroy("focused-pane");
			placeholder.remove();
		}
	});
});

describe("browserRuntimeRegistry open page lookup", () => {
	test("finds only a visible, loaded pane on the same page", () => {
		const makeEntry = (
			currentUrl: string,
			overrides: { visible?: boolean; isLoading?: boolean } = {},
		) => ({
			state: {
				currentUrl,
				pageTitle: `Title of ${currentUrl}`,
				isLoading: overrides.isLoading ?? false,
				error: null,
			},
			webContentsId: 7,
			visible: overrides.visible ?? true,
		});
		const registryInternals = browserRuntimeRegistry as unknown as {
			entries: Map<string, ReturnType<typeof makeEntry>>;
		};
		const panes = {
			"lookup-hidden": makeEntry("https://example.com/docs", {
				visible: false,
			}),
			"lookup-loading": makeEntry("https://example.com/docs", {
				isLoading: true,
			}),
			"lookup-open": makeEntry("https://example.com/docs#intro"),
		};
		for (const [paneId, entry] of Object.entries(panes)) {
			registryInternals.entries.set(paneId, entry);
		}
		try {
			expect(
				browserRuntimeRegistry.findOpenPage("https://example.com/docs"),
			).toEqual({
				paneId: "lookup-open",
				title: "Title of https://example.com/docs#intro",
			});
			expect(
				browserRuntimeRegistry.findOpenPage("https://example.com/other"),
			).toBeNull();
			expect(browserRuntimeRegistry.findOpenPage("not a url")).toBeNull();
		} finally {
			for (const paneId of Object.keys(panes)) {
				registryInternals.entries.delete(paneId);
			}
		}
	});
});
