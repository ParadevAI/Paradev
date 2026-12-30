type Log = (label: string) => void;

/** Set by the chat screen in development builds, to time the reads of a chat open. */
export const readTiming: { log: Log | null } = { log: null };

const CHAT_OPEN_READS =
	/^(chatHistory\.\w+|cloudWorkspace\.(access|list|gateOrigin))$/;
const WAKES = /"wake":true/;

let reads = 0;

function procedures(url: string): string[] {
	return url.match(/\/trpc\/([^?]+)/)?.[1]?.split(",") ?? [];
}

/** Numbers each read, so a retry or two reads of one name stay apart in the log. */
export function timedFetch(
	fetchImpl: typeof fetch,
	timed: RegExp = CHAT_OPEN_READS,
): typeof fetch {
	return async (input, init) => {
		const log = readTiming.log;
		const url = String(input instanceof Request ? input.url : input);
		const name = procedures(url)
			.filter((procedure) => timed.test(procedure))
			.join(",");
		if (!log || !name) return fetchImpl(input, init);
		const wake = typeof init?.body === "string" && WAKES.test(init.body);
		reads += 1;
		const read = `read #${reads} ${name}${wake ? " wake" : ""}`;
		log(`${read} sent`);
		try {
			const response = await fetchImpl(input, init);
			log(
				`${read} headers status=${response.status} length=${response.headers.get("content-length") ?? "?"}`,
			);
			const body = await response.text();
			log(`${read} body chars=${body.length}`);
			return new Response(body, {
				status: response.status,
				statusText: response.statusText,
				headers: response.headers,
			});
		} catch (error) {
			log(`${read} failed ${error instanceof Error ? error.name : "unknown"}`);
			throw error;
		}
	};
}
