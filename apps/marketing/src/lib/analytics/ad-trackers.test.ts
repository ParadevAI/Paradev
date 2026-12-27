import { afterEach, expect, test } from "bun:test";

import { ANALYTICS_CONSENT_KEY } from "@/lib/constants";
import { scheduleAdTrackers } from "./ad-trackers";
import { hasLoadedTracker } from "./consent";

const globals = globalThis as { window?: unknown; document?: unknown };

afterEach(() => {
	delete globals.window;
	delete globals.document;
});

function setupPage(origin = "https://paradev.com") {
	const stored = new Map<string, string>();
	const appended: string[] = [];
	const idle: (() => void)[] = [];
	const pageDocument = {
		readyState: "complete",
		cookie: "paradev-consent-region=opt-out",
		createElement: () => ({}),
		head: {
			appendChild: (script: { src: string }) => appended.push(script.src),
		},
	};
	globals.document = pageDocument;
	const page = Object.assign(new EventTarget(), {
		location: { origin },
		dataLayer: [] as ArrayLike<unknown>[],
		document: pageDocument,
		localStorage: { getItem: (key: string) => stored.get(key) ?? null },
		requestIdleCallback: (callback: () => void) => idle.push(callback),
		cancelIdleCallback: () => {},
	});

	globals.window = page;
	return { page, stored, appended, idle };
}

test("a decline before the queued load runs keeps all tags out", () => {
	const { stored, appended, idle } = setupPage();
	scheduleAdTrackers();
	stored.set(ANALYTICS_CONSENT_KEY, "declined");
	for (const callback of idle) callback();

	expect(appended).toEqual([]);
	expect(hasLoadedTracker()).toBe(false);
	expect((globals.window as { gtag?: unknown }).gtag).toBeUndefined();
});

test("the production page configures GA4 once alongside Ads after consent", () => {
	const { page, stored, appended, idle } = setupPage();
	page.document.cookie = "paradev-consent-region=opt-in";
	scheduleAdTrackers();
	idle.shift()?.();
	expect(page.dataLayer).toEqual([]);

	stored.set(ANALYTICS_CONSENT_KEY, "accepted");
	scheduleAdTrackers();
	scheduleAdTrackers();
	for (const callback of idle) callback();

	expect(
		appended.filter((url) => url.includes("googletagmanager.com")),
	).toEqual(["https://www.googletagmanager.com/gtag/js?id=AW-18209336001"]);
	expect(page.dataLayer.map((args) => Array.from(args)).slice(1)).toEqual([
		["config", "AW-18209336001"],
		[
			"config",
			"G-MTN3J5D3K6",
			{
				allow_google_signals: false,
				allow_ad_personalization_signals: false,
			},
		],
	]);
});

test("a preview does not send traffic to Paradev's GA4 stream", () => {
	const { page, idle } = setupPage("https://preview.example.test");
	scheduleAdTrackers();
	for (const callback of idle) callback();
	expect(page.dataLayer.map((args) => Array.from(args)).slice(1)).toEqual([
		["config", "AW-18209336001"],
	]);
});
