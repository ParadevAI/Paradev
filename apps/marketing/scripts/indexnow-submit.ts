import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HOST = "paradev.com";
const SITEMAP_URL = `https://${HOST}/sitemap.xml`;
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const BATCH_SIZE = 10_000;

function readKey(): string {
	const publicDir = join(import.meta.dir, "..", "public");
	const keyFiles = readdirSync(publicDir).filter((name) =>
		/^[0-9a-f]{32}\.txt$/.test(name),
	);
	if (keyFiles.length !== 1) {
		throw new Error(
			`Expected one IndexNow key file in ${publicDir}, found ${keyFiles.length}`,
		);
	}
	const [keyFile] = keyFiles as [string];
	const key = readFileSync(join(publicDir, keyFile), "utf8").trim();
	if (`${key}.txt` !== keyFile) {
		throw new Error(`${keyFile} does not contain its own key`);
	}
	return key;
}

/** Each URL with the day of its `<lastmod>`, or null when it has none. */
export type UrlDays = Record<string, string | null>;

function extractLocs(xml: string): string[] {
	return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(
		(match) => match[1] as string,
	);
}

export function extractUrlDays(xml: string): UrlDays {
	const days: UrlDays = {};
	for (const [, entry] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
		const [loc] = extractLocs(entry as string);
		if (!loc) continue;
		const lastmod = /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/.exec(entry as string);
		days[loc] = lastmod ? (lastmod[1] as string).slice(0, 10) : null;
	}
	return days;
}

/**
 * The URLs to submit: those never submitted, and those whose `<lastmod>` is on
 * a different day than when last submitted. IndexNow asks for changed URLs
 * only, and comparing days keeps a page whose date moves all day (a profile)
 * to one submission a day.
 */
export function changedUrls(submitted: UrlDays, current: UrlDays): string[] {
	return Object.keys(current).filter((url) => {
		if (!(url in submitted)) return true;
		const day = current[url];
		return day != null && day !== submitted[url];
	});
}

async function fetchText(url: string): Promise<string> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`GET ${url} failed: ${response.status}`);
	}
	return response.text();
}

async function collectUrlDays(sitemapUrl: string): Promise<UrlDays> {
	const xml = await fetchText(sitemapUrl);
	if (!xml.includes("<sitemapindex")) return extractUrlDays(xml);
	const children = await Promise.all(extractLocs(xml).map(collectUrlDays));
	return Object.assign({}, ...children);
}

/** The state after `urls` were submitted. Other URLs keep their recorded day. */
export function recordSubmitted(
	submitted: UrlDays,
	current: UrlDays,
	urls: string[],
): UrlDays {
	const next = { ...submitted };
	for (const url of urls) next[url] = current[url] ?? null;
	return next;
}

function argValue(name: string): string | undefined {
	const index = process.argv.indexOf(name);
	if (index === -1) return undefined;
	const value = process.argv[index + 1];
	if (!value || value.startsWith("--")) {
		throw new Error(`${name} needs a value`);
	}
	return value;
}

/**
 * Submits the whole sitemap. With `--state <file>` it submits only the URLs
 * that changed since the submissions recorded in that file, then records the
 * new ones there. A missing file means nothing was submitted yet.
 */
async function main() {
	const dryRun = process.argv.includes("--dry-run");
	const statePath = argValue("--state");
	const key = readKey();
	const current = Object.fromEntries(
		Object.entries(await collectUrlDays(SITEMAP_URL)).filter(
			([url]) => new URL(url).hostname === HOST,
		),
	);
	const submitted: UrlDays =
		statePath && existsSync(statePath)
			? JSON.parse(readFileSync(statePath, "utf8"))
			: {};
	const urls = statePath
		? changedUrls(submitted, current)
		: Object.keys(current);
	const batches: string[][] = [];
	for (let i = 0; i < urls.length; i += BATCH_SIZE) {
		batches.push(urls.slice(i, i + BATCH_SIZE));
	}
	console.log(
		`${urls.length} of ${Object.keys(current).length} URLs from ${SITEMAP_URL} to submit, ${batches.length} batch(es)`,
	);
	if (dryRun) return;

	let failed = false;
	for (const [index, urlList] of batches.entries()) {
		const response = await fetch(INDEXNOW_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "application/json; charset=utf-8" },
			body: JSON.stringify({
				host: HOST,
				key,
				keyLocation: `https://${HOST}/${key}.txt`,
				urlList,
			}),
		});
		console.log(
			`Batch ${index + 1}/${batches.length} (${urlList.length} URLs): ${response.status} ${await response.text()}`,
		);
		if (!response.ok) failed = true;
	}
	if (failed) {
		process.exitCode = 1;
		return;
	}
	// URLs that left the sitemap stay recorded, so one that comes back is not new.
	if (statePath) {
		writeFileSync(
			statePath,
			JSON.stringify(recordSubmitted(submitted, current, urls)),
		);
	}
}

if (import.meta.main) await main();
