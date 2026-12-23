import { expect, test } from "bun:test";
import { usageFromStream } from "./usage.ts";

const stream = (text: string) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			const bytes = new TextEncoder().encode(text);
			controller.enqueue(bytes.slice(0, 40));
			controller.enqueue(bytes.slice(40));
			controller.close();
		},
	});

test("the latest of each count wins, and cache tokens count as input", async () => {
	const events = [
		'data: {"type":"message_start","message":{"usage":{"input_tokens":10,"output_tokens":1,"cache_read_input_tokens":100,"cache_creation_input_tokens":5}}}',
		"data: not json",
		'data: {"type":"message_delta","usage":{"output_tokens":42}}',
		"",
	].join("\n");
	expect(await usageFromStream(stream(events))).toEqual({
		inputTokens: 115,
		outputTokens: 42,
		cacheReadTokens: 100,
		cacheWriteTokens: 5,
	});
});
