type Log = (label: string) => void;

/** Set by the chat screen in development builds, to time its history reads. */
export const historyReadTiming: { log: Log | null } = { log: null };

export function timedFetch(fetchImpl: typeof fetch): typeof fetch {
	return async (input, init) => {
		const log = historyReadTiming.log;
		const url = String(input instanceof Request ? input.url : input);
		const name = url.match(/chatHistory\.\w+/)?.[0];
		if (!log || !name) return fetchImpl(input, init);
		const response = await fetchImpl(input, init);
		log(
			`${name} headers status=${response.status} length=${response.headers.get("content-length") ?? "?"}`,
		);
		const body = await response.text();
		log(`${name} body read chars=${body.length}`);
		return new Response(body, {
			status: response.status,
			statusText: response.statusText,
			headers: response.headers,
		});
	};
}
