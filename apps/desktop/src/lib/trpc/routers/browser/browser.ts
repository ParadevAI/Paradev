import type { PageViewportZoom } from "@superset/shared/page-zoom";
import { observable } from "@trpc/server/observable";
import { session } from "electron";
import {
	type BrowserOpenRequest,
	browserManager,
	guestUrlOrBlank,
} from "main/lib/browser/browser-manager";
import { clearPaneData } from "main/lib/browser/clear-pane-data";
import { type PaneViewEvent, paneViews } from "main/lib/browser/pane-views";
import { screenshotManager } from "main/lib/screenshot-manager";
import { BROWSER_PARTITION, BROWSER_ZOOM } from "shared/constants";
import type { ForwardedKey } from "shared/hotkey-chord";
import { z } from "zod";
import { publicProcedure, router } from "../..";
import { createBrowserExtensionsRouter } from "./extensions";

export const createBrowserRouter = () => {
	return router({
		extensions: createBrowserExtensionsRouter(),

		register: publicProcedure
			.input(
				z.object({
					paneId: z.string(),
					webContentsId: z.number(),
					// Optional: v1 browser panes register without workspace scoping
					// and stay invisible to the browser bridge.
					workspaceId: z.string().optional(),
				}),
			)
			.mutation(({ input }) => {
				browserManager.register(
					input.paneId,
					input.webContentsId,
					input.workspaceId,
				);
				return { success: true };
			}),

		unregister: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => {
				browserManager.unregister(input.paneId);
				paneViews.destroy(input.paneId);
				return { success: true };
			}),

		createView: publicProcedure
			.input(
				z.object({
					paneId: z.string(),
					url: z.string(),
					workspaceId: z.string().optional(),
				}),
			)
			.mutation(({ input, ctx }) => {
				if (!ctx.senderWindow) return { webContentsId: null };
				const webContentsId = paneViews.create(
					input.paneId,
					ctx.senderWindow,
					guestUrlOrBlank(input.url),
				);
				browserManager.register(input.paneId, webContentsId, input.workspaceId);
				return { webContentsId };
			}),

		placeView: publicProcedure
			.input(
				z.object({
					paneId: z.string(),
					rect: z.object({
						x: z.number(),
						y: z.number(),
						width: z.number(),
						height: z.number(),
					}),
					placement: z.enum(["shown", "parked", "hidden"]),
				}),
			)
			.mutation(({ input }) => {
				paneViews.place(input.paneId, input.rect, input.placement);
			}),

		onViewEvent: publicProcedure.subscription(({ ctx }) => {
			return observable<PaneViewEvent>((emit) => {
				const windowId = ctx.senderWindow?.id;
				if (windowId == null) return () => {};
				const handler = (event: PaneViewEvent) => emit.next(event);
				paneViews.on(`event:${windowId}`, handler);
				return () => {
					paneViews.off(`event:${windowId}`, handler);
				};
			});
		}),

		getViewState: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.query(({ input }) => paneViews.committed(input.paneId)),

		captureView: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(async ({ input }) => {
				const wc = browserManager.getWebContents(input.paneId);
				if (!wc) return { dataUrl: null };
				const image = await wc.capturePage();
				if (image.isEmpty()) return { dataUrl: null };
				return {
					dataUrl: `data:image/jpeg;base64,${image.toJPEG(85).toString("base64")}`,
				};
			}),

		focusView: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => {
				browserManager.getWebContents(input.paneId)?.focus();
			}),

		findInPage: publicProcedure
			.input(
				z.object({
					paneId: z.string(),
					text: z.string(),
					forward: z.boolean().optional(),
					findNext: z.boolean().optional(),
					matchCase: z.boolean().optional(),
				}),
			)
			.mutation(({ input }) => {
				const { paneId, text, ...options } = input;
				browserManager.getWebContents(paneId)?.findInPage(text, options);
			}),

		stopFindInPage: publicProcedure
			.input(
				z.object({
					paneId: z.string(),
					action: z.enum([
						"clearSelection",
						"keepSelection",
						"activateSelection",
					]),
				}),
			)
			.mutation(({ input }) => {
				browserManager
					.getWebContents(input.paneId)
					?.stopFindInPage(input.action);
			}),

		print: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => {
				browserManager
					.getWebContents(input.paneId)
					?.print({ printBackground: true });
			}),

		setZoomFactor: publicProcedure
			.input(z.object({ paneId: z.string(), factor: z.number() }))
			.mutation(({ input }) => {
				browserManager
					.getWebContents(input.paneId)
					?.setZoomFactor(input.factor);
			}),

		stepZoomFactor: publicProcedure
			.input(z.object({ paneId: z.string(), direction: z.enum(["in", "out"]) }))
			.mutation(({ input }) => {
				const wc = browserManager.getWebContents(input.paneId);
				if (!wc) return { factor: null };
				// Zoom is per-origin, so another pane may have moved it; step from
				// what the page renders at now, and round so steps do not drift.
				const delta =
					input.direction === "in" ? BROWSER_ZOOM.step : -BROWSER_ZOOM.step;
				const factor = Math.min(
					BROWSER_ZOOM.max,
					Math.max(
						BROWSER_ZOOM.min,
						Math.round((wc.getZoomFactor() + delta) * 100) / 100,
					),
				);
				wc.setZoomFactor(factor);
				return { factor };
			}),

		navigate: publicProcedure
			.input(z.object({ paneId: z.string(), url: z.string() }))
			.mutation(({ input }) => {
				browserManager.navigate(input.paneId, input.url);
				return { success: true };
			}),

		goBack: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => {
				const wc = browserManager.getWebContents(input.paneId);
				if (wc?.canGoBack()) wc.goBack();
				return { success: true };
			}),

		goForward: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => {
				const wc = browserManager.getWebContents(input.paneId);
				if (wc?.canGoForward()) wc.goForward();
				return { success: true };
			}),

		reload: publicProcedure
			.input(z.object({ paneId: z.string(), hard: z.boolean().optional() }))
			.mutation(({ input }) => {
				const wc = browserManager.getWebContents(input.paneId);
				if (!wc) return { success: false };
				if (input.hard) {
					wc.reloadIgnoringCache();
				} else {
					wc.reload();
				}
				return { success: true };
			}),

		screenshot: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(async ({ input }) => {
				const { image, url } = await browserManager.screenshot(input.paneId);
				const saved = screenshotManager.save(image, { url });
				return { base64: saved.base64, id: saved.id };
			}),

		capturePreview: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => browserManager.capturePreview(input.paneId)),

		evaluateJS: publicProcedure
			.input(z.object({ paneId: z.string(), code: z.string() }))
			.mutation(async ({ input }) => {
				const result = await browserManager.evaluateJS(
					input.paneId,
					input.code,
				);
				return { result };
			}),

		// --- Design mode (element picker) ---
		// Enable injects the picker overlay into the guest; disable cancels any
		// in-flight selection and removes the overlay.
		designModeSet: publicProcedure
			.input(z.object({ paneId: z.string(), enabled: z.boolean() }))
			.mutation(async ({ input }) => {
				const ok = await browserManager.setDesignMode(
					input.paneId,
					input.enabled,
				);
				return { ok };
			}),

		// Long-lived by design: resolves when the user clicks an element, cancels,
		// navigates away, or the controller's hard timeout fires.
		designModeAwaitSelection: publicProcedure
			.input(z.object({ paneId: z.string(), opId: z.string() }))
			.mutation(({ input }) => {
				return browserManager.awaitDesignSelection(input.paneId, input.opId);
			}),

		designModeCancel: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => {
				browserManager.cancelDesignSelection(input.paneId);
				return { success: true };
			}),

		designModeScreenshot: publicProcedure
			.input(
				z.object({
					paneId: z.string(),
					rect: z.object({
						x: z.number(),
						y: z.number(),
						width: z.number(),
						height: z.number(),
					}),
				}),
			)
			.mutation(async ({ input }) => {
				const screenshot = await browserManager.captureDesignScreenshot(
					input.paneId,
					input.rect,
				);
				return { screenshot };
			}),

		getConsoleLogs: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.query(({ input }) => {
				return browserManager.getConsoleLogs(input.paneId);
			}),

		consoleStream: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<{
					level: string;
					message: string;
					timestamp: number;
				}>((emit) => {
					const handler = (entry: {
						level: string;
						message: string;
						timestamp: number;
					}) => {
						emit.next(entry);
					};
					browserManager.on(`console:${input.paneId}`, handler);
					return () => {
						browserManager.off(`console:${input.paneId}`, handler);
					};
				});
			}),

		onNewWindow: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<{ url: string }>((emit) => {
					const handler = (url: string) => {
						emit.next({ url });
					};
					browserManager.on(`new-window:${input.paneId}`, handler);
					return () => {
						browserManager.off(`new-window:${input.paneId}`, handler);
					};
				});
			}),

		onContextMenuAction: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<{ action: string; url: string }>((emit) => {
					const handler = (data: { action: string; url: string }) => {
						emit.next(data);
					};
					browserManager.on(`context-menu-action:${input.paneId}`, handler);
					return () => {
						browserManager.off(`context-menu-action:${input.paneId}`, handler);
					};
				});
			}),

		onClosePane: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<void>((emit) => {
					const handler = () => {
						emit.next();
					};
					browserManager.on(`close-pane:${input.paneId}`, handler);
					return () => {
						browserManager.off(`close-pane:${input.paneId}`, handler);
					};
				});
			}),

		onReloadPane: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<void>((emit) => {
					const handler = () => {
						emit.next();
					};
					browserManager.on(`reload-pane:${input.paneId}`, handler);
					return () => {
						browserManager.off(`reload-pane:${input.paneId}`, handler);
					};
				});
			}),

		// The guest WebContents gained focus — Electron's signal for focus
		// moving between WebContents in the same window, which is what a click
		// into the page does. Clicking anywhere else in a pane activates it via
		// a host mousedown handler; this is that same activation for a click
		// the webview swallowed before it ever reached the host DOM.
		onPaneFocus: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<void>((emit) => {
					const handler = () => {
						emit.next();
					};
					browserManager.on(`pane-focus:${input.paneId}`, handler);
					return () => {
						browserManager.off(`pane-focus:${input.paneId}`, handler);
					};
				});
			}),

		onViewportZoom: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<PageViewportZoom>((emit) => {
					const handler = (viewport: PageViewportZoom) => {
						emit.next(viewport);
					};
					browserManager.on(`viewport-zoom:${input.paneId}`, handler);
					return () => {
						browserManager.off(`viewport-zoom:${input.paneId}`, handler);
					};
				});
			}),

		// Renderer-registered canonical chords the main process should suppress in
		// the focused guest and forward for replay (override/layout-aware).
		setForwardableChords: publicProcedure
			.input(z.object({ chords: z.array(z.string()) }))
			.mutation(({ input }) => {
				browserManager.setForwardableChords(input.chords);
				return { success: true };
			}),

		// Keystrokes intercepted from the focused guest webview, replayed by the
		// renderer into its hotkey system (guest focus hides them from the host).
		onKeyForward: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.subscription(({ input }) => {
				return observable<ForwardedKey>((emit) => {
					const handler = (key: ForwardedKey) => {
						emit.next(key);
					};
					browserManager.on(`key-forward:${input.paneId}`, handler);
					return () => {
						browserManager.off(`key-forward:${input.paneId}`, handler);
					};
				});
			}),

		// Keystrokes intercepted while one of the calling window's own iframes
		// had focus (a page pane, the PDF viewer). Scoped to that window: a
		// replay must land in the renderer whose frame swallowed the key.
		onHostKeyForward: publicProcedure.subscription(({ ctx }) => {
			return observable<ForwardedKey>((emit) => {
				const wc = ctx.senderWindow?.webContents;
				if (!wc) return () => {};
				const channel = `host-key-forward:${wc.id}`;
				const handler = (key: ForwardedKey) => {
					emit.next(key);
				};
				browserManager.on(channel, handler);
				return () => {
					browserManager.off(channel, handler);
				};
			});
		}),

		// External open requests (CLI/agents via the browser bridge). A global
		// renderer hook opens them in the background, navigating only when
		// the caller explicitly requests that the browser be shown.
		onOpenRequest: publicProcedure.subscription(() => {
			return observable<BrowserOpenRequest>((emit) => {
				const handler = (request: BrowserOpenRequest) => {
					emit.next(request);
				};
				browserManager.on("open-request", handler);
				return () => {
					browserManager.off("open-request", handler);
				};
			});
		}),

		resolveOpenRequest: publicProcedure
			.input(z.object({ requestId: z.string(), paneId: z.string() }))
			.mutation(({ input }) => {
				browserManager.resolveOpenRequest(input.requestId, input.paneId);
				return { success: true };
			}),

		getUnloadInfo: publicProcedure
			.input(z.object({ paneIds: z.array(z.string()) }))
			.query(({ input }) => browserManager.getUnloadInfo(input.paneIds)),

		onAgentUse: publicProcedure.subscription(() => {
			return observable<{ paneId: string }>((emit) => {
				const handler = (event: { paneId: string }) => {
					emit.next(event);
				};
				browserManager.on("agent-use", handler);
				return () => {
					browserManager.off("agent-use", handler);
				};
			});
		}),

		// Panes with agent work in flight (a live CDP session or an in-flight
		// capture). The renderer registry parks these presentable — a
		// visibility-hidden webview gets no compositor frames, so screenshots
		// hang — and exempts them from hidden-webview LRU eviction so a pane
		// isn't destroyed out from under an attached agent. Emits the full set
		// on every change, plus once on subscribe.
		onAgentActivePanes: publicProcedure.subscription(() => {
			return observable<{ paneIds: string[] }>((emit) => {
				const handler = (state: { paneIds: string[] }) => {
					emit.next(state);
				};
				browserManager.on("agent-active", handler);
				emit.next({ paneIds: browserManager.getAgentActivePaneIds() });
				return () => {
					browserManager.off("agent-active", handler);
				};
			});
		}),

		openDevTools: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.mutation(({ input }) => {
				browserManager.openDevTools(input.paneId);
				return { success: true };
			}),

		getPageInfo: publicProcedure
			.input(z.object({ paneId: z.string() }))
			.query(({ input }) => {
				const wc = browserManager.getWebContents(input.paneId);
				if (!wc) return null;
				return {
					url: wc.getURL(),
					title: wc.getTitle(),
					canGoBack: wc.canGoBack(),
					canGoForward: wc.canGoForward(),
					isLoading: wc.isLoading(),
				};
			}),

		clearBrowsingData: publicProcedure
			.input(
				z.object({
					type: z.enum(["cookies", "cache", "storage", "all"]),
				}),
			)
			.mutation(async ({ input }) => {
				await clearPaneData(
					session.fromPartition(BROWSER_PARTITION),
					input.type,
				);
				return { success: true };
			}),

		// Chrome's "device toolbar" — a fixed viewport size for responsive
		// testing. null clears the emulation and returns to the real window size.
		setDeviceEmulation: publicProcedure
			.input(
				z.object({
					paneId: z.string(),
					params: z
						.object({
							width: z.number(),
							height: z.number(),
							scale: z.number().positive().max(1).optional(),
						})
						.nullable(),
				}),
			)
			.mutation(({ input }) => {
				browserManager.setDeviceEmulation(input.paneId, input.params);
				return { success: true };
			}),

		// Sites the browser session has cookies for — the closest thing to
		// "signed-in sites" this app can show without a real credential vault
		// (imported "logins" are cookies, not stored passwords).
		getCookieDomains: publicProcedure.query(async () => {
			const cookies = await session
				.fromPartition(BROWSER_PARTITION)
				.cookies.get({});
			const domains = new Map<string, number>();
			for (const cookie of cookies) {
				if (!cookie.domain) continue;
				const domain = cookie.domain.replace(/^\./, "");
				domains.set(domain, (domains.get(domain) ?? 0) + 1);
			}
			return [...domains.entries()]
				.map(([domain, cookieCount]) => ({ domain, cookieCount }))
				.sort((a, b) => a.domain.localeCompare(b.domain));
		}),

		clearCookiesForDomain: publicProcedure
			.input(z.object({ domain: z.string() }))
			.mutation(async ({ input }) => {
				const ses = session.fromPartition(BROWSER_PARTITION);
				const cookies = await ses.cookies.get({ domain: input.domain });
				await Promise.all(
					cookies.map((cookie) => {
						const scheme = cookie.secure ? "https" : "http";
						const domain = (cookie.domain ?? input.domain).replace(/^\./, "");
						const url = `${scheme}://${domain}${cookie.path}`;
						return ses.cookies.remove(url, cookie.name);
					}),
				);
				return { success: true };
			}),
	});
};
