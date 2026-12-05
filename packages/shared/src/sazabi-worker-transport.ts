import { type CloudflareOptions, suppressTracing } from "@sentry/cloudflare";
import {
	type BaseTransportOptions,
	createTransport,
	makeMultiplexedTransport,
	type PromiseBuffer,
	SENTRY_BUFFER_FULL_ERROR,
	type Transport,
	type TransportMakeRequestResponse,
	type TransportRequest,
} from "@sentry/core";

// Same as @sentry/cloudflare's private makeCloudflareTransport: requests wait
// for flush(), which the SDK runs in the request's own waitUntil.
function makeDeferredBuffer(
	size = 30,
): PromiseBuffer<TransportMakeRequestResponse> {
	let tasks: Array<() => PromiseLike<TransportMakeRequestResponse>> = [];
	return {
		$: [],
		add(task) {
			if (tasks.length >= size) return Promise.reject(SENTRY_BUFFER_FULL_ERROR);
			tasks.push(task);
			return Promise.resolve({});
		},
		drain(timeout) {
			const pending = tasks;
			tasks = [];
			return new Promise((resolve) => {
				const timer = setTimeout(() => {
					if (timeout && timeout > 0) resolve(false);
				}, timeout);
				Promise.all(pending.map((task) => task().then(null, () => {}))).then(
					() => {
						clearTimeout(timer);
						resolve(true);
					},
				);
			});
		},
	};
}

function makeWorkerTransport(options: BaseTransportOptions): Transport {
	const makeRequest = (request: TransportRequest) =>
		suppressTracing(() =>
			fetch(options.url, {
				body: request.body as BodyInit,
				method: "POST",
				headers: options.headers,
			}).then(async (response): Promise<TransportMakeRequestResponse> => {
				await response.text().catch(() => {});
				return {
					statusCode: response.status,
					headers: {
						"x-sentry-rate-limits": response.headers.get(
							"X-Sentry-Rate-Limits",
						),
						"retry-after": response.headers.get("Retry-After"),
					},
				};
			}),
		);
	return createTransport(options, makeRequest, makeDeferredBuffer());
}

/** Sends every envelope to both DSNs; undefined keeps the SDK's own transport. */
export function sazabiWorkerTransport(
	sentryDsn: string | undefined,
	sazabiDsn: string | undefined,
): CloudflareOptions["transport"] {
	if (!sentryDsn || !sazabiDsn) return undefined;
	// @sentry/core 10.75.2 here and 10.68.0 in the SDK: same transport code, distinct types.
	return makeMultiplexedTransport(makeWorkerTransport, () => [
		sentryDsn,
		sazabiDsn,
	]) as unknown as CloudflareOptions["transport"];
}
