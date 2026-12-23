import type {
	PageStorageReadback,
	PageStorageScope,
	PageStorageWriteRequest,
} from "@superset/shared/page-storage";
import { pageStorageRecordsPath } from "@superset/shared/page-storage-hub";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";

const STORAGE_TIMEOUT_MS = 10_000;

export async function realtimeFor(
	ctx: ToolContext,
): Promise<{ url: string; jwt: string }> {
	if (!ctx.realtime) {
		throw new ToolError("Page storage is not reachable from here");
	}
	return ctx.realtime();
}

async function send(
	fetchImpl: typeof fetch,
	url: string,
	init: RequestInit,
	timeoutMs: number,
): Promise<Response> {
	try {
		return await fetchImpl(url, {
			...init,
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch (error) {
		if (error instanceof Error && error.name === "TimeoutError") {
			throw new ToolError(
				`Page storage did not answer within ${timeoutMs / 1000} seconds`,
				"Try again. If it keeps happening, check your network",
			);
		}
		throw error;
	}
}

async function errorField(response: Response): Promise<string | undefined> {
	return (
		(await response.json().catch(() => null)) as { error?: string } | null
	)?.error;
}

export async function readStorage({
	realtimeUrl,
	jwt,
	pageId,
	key,
	scope,
	fetchImpl = fetch,
	timeoutMs = STORAGE_TIMEOUT_MS,
}: {
	realtimeUrl: string;
	jwt: string;
	pageId: string;
	key?: string;
	scope?: PageStorageScope;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
}): Promise<PageStorageReadback> {
	const path = pageStorageRecordsPath(pageId, key);
	const url =
		scope && scope !== "slot" && key !== undefined
			? `${realtimeUrl}${path}&scope=${scope}`
			: `${realtimeUrl}${path}`;
	const response = await send(
		fetchImpl,
		url,
		{ headers: { authorization: `Bearer ${jwt}` } },
		timeoutMs,
	);
	if (response.ok) return (await response.json()) as PageStorageReadback;
	const error = await errorField(response);
	switch (response.status) {
		case 401:
			throw new ToolError(
				"Page storage did not accept your credentials",
				"Sign in again (CLI: paradev auth login)",
			);
		case 403:
			throw new ToolError(
				error ?? "You cannot read this page's storage",
				"Only the creator can read a just_me page's storage; for other pages, members of the page's organization can",
			);
		case 404:
			throw new ToolError(
				"This page has no published version",
				"Publish it first: paradev pages publish",
			);
		default:
			throw new ToolError(
				error ?? `Page storage refused the request (${response.status})`,
			);
	}
}

export async function writeStorage({
	realtimeUrl,
	jwt,
	pageId,
	request,
	fetchImpl = fetch,
	timeoutMs = STORAGE_TIMEOUT_MS,
}: {
	realtimeUrl: string;
	jwt: string;
	pageId: string;
	request: PageStorageWriteRequest;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
}): Promise<{ ok: true }> {
	const response = await send(
		fetchImpl,
		`${realtimeUrl}${pageStorageRecordsPath(pageId)}`,
		{
			method: "POST",
			headers: {
				authorization: `Bearer ${jwt}`,
				"content-type": "application/json",
			},
			body: JSON.stringify(request),
		},
		timeoutMs,
	);
	if (response.ok) return { ok: true };
	const error = await errorField(response);
	throw new ToolError(
		error ??
			(response.status === 404
				? "Page not found or not published (404)"
				: `Page storage refused the write (${response.status})`),
		response.status === 403
			? "Only signed-in members of the page's organization can write its storage (on a just_me page, only its creator)"
			: undefined,
	);
}
