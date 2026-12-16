export type ReportedUsage = Partial<
	Record<
		| "input_tokens"
		| "output_tokens"
		| "cache_read_input_tokens"
		| "cache_creation_input_tokens",
		number
	>
>;

export function toUsage(reported: ReportedUsage = {}) {
	const cacheRead = reported.cache_read_input_tokens ?? 0;
	const cacheWrite = reported.cache_creation_input_tokens ?? 0;
	return {
		inputTokens: (reported.input_tokens ?? 0) + cacheRead + cacheWrite,
		outputTokens: reported.output_tokens ?? 0,
		cacheReadTokens: cacheRead,
		cacheWriteTokens: cacheWrite,
	};
}

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** Usage from an Anthropic event stream. Each event's counts are cumulative, so the latest of each number wins. */
export async function usageFromStream(body: ReadableStream<Uint8Array>) {
	const latest: Record<string, number> = {};
	const decoder = new TextDecoder();
	let buffer = "";
	for await (const chunk of body) {
		buffer += decoder.decode(chunk, { stream: true });
		const lines = buffer.split("\n");
		buffer = lines.pop() ?? "";
		for (const line of lines) {
			if (!line.startsWith("data:")) continue;
			const event = parsed(line.slice(5)) as {
				type?: string;
				message?: { usage?: Record<string, unknown> };
				usage?: Record<string, unknown>;
			} | null;
			const reported =
				event?.type === "message_start"
					? event.message?.usage
					: event?.type === "message_delta"
						? event.usage
						: undefined;
			for (const [key, value] of Object.entries(reported ?? {})) {
				if (typeof value === "number") latest[key] = value;
			}
		}
	}
	return toUsage(latest);
}
