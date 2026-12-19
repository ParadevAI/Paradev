import { describe, expect, test } from "bun:test";
import {
	changedUrls,
	extractUrlDays,
	recordSubmitted,
} from "./indexnow-submit";

describe("extractUrlDays", () => {
	test("reads each URL with the day of its lastmod", () => {
		const xml = `<urlset>
<url><loc>https://paradev.com/a</loc><lastmod>2026-12-08T10:39:14.000Z</lastmod></url>
<url>
<loc>https://paradev.com/b</loc>
<xhtml:link rel="alternate" hreflang="ja" href="https://paradev.com/ja/b" />
</url>
</urlset>`;
		expect(extractUrlDays(xml)).toEqual({
			"https://paradev.com/a": "2026-12-08",
			"https://paradev.com/b": null,
		});
	});
});

describe("changedUrls", () => {
	const submitted = {
		"https://paradev.com/dated": "2026-12-08",
		"https://paradev.com/undated": null,
		"https://paradev.com/gone": "2026-12-01",
	};

	test("nothing changed submits nothing", () => {
		expect(
			changedUrls(submitted, {
				"https://paradev.com/dated": "2026-12-08",
				"https://paradev.com/undated": null,
			}),
		).toEqual([]);
	});

	test("a new URL and a URL with a new day are submitted", () => {
		expect(
			changedUrls(submitted, {
				"https://paradev.com/dated": "2026-12-09",
				"https://paradev.com/undated": null,
				"https://paradev.com/new": null,
			}),
		).toEqual(["https://paradev.com/dated", "https://paradev.com/new"]);
	});

	test("a URL that lost its date is not submitted", () => {
		expect(
			changedUrls(submitted, { "https://paradev.com/dated": null }),
		).toEqual([]);
	});

	test("with no earlier submission every URL is submitted", () => {
		expect(changedUrls({}, { "https://paradev.com/a": null })).toEqual([
			"https://paradev.com/a",
		]);
	});
});

describe("recordSubmitted", () => {
	test("records the submitted URLs and keeps the day of the others", () => {
		const submitted = {
			"https://paradev.com/lost-date": "2026-12-08",
			"https://paradev.com/gone": "2026-12-01",
		};
		const current = {
			"https://paradev.com/lost-date": null,
			"https://paradev.com/new": "2026-12-10",
		};
		expect(
			recordSubmitted(submitted, current, changedUrls(submitted, current)),
		).toEqual({
			"https://paradev.com/lost-date": "2026-12-08",
			"https://paradev.com/gone": "2026-12-01",
			"https://paradev.com/new": "2026-12-10",
		});
	});
});
