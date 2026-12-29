import { expect, spyOn, test } from "bun:test";
import { jsonlStreamConsumer } from "@trpc/server/unstable-core-do-not-import";

// Guards the bun patch on @trpc/server (DESKTOP-2D2, patches/README.md).
// patchedDependencies is keyed to an exact version, so a version bump silently
// drops the patch. If this fails after a bump, follow patches/README.md.
test("a line spread over many chunks is scanned once, not once per chunk", async () => {
	const value = "x".repeat(64_000);
	const body = `${JSON.stringify({ 0: [[value]] })}\n`;
	const bytes = new TextEncoder().encode(body);
	const from = new ReadableStream<Uint8Array>({
		start(controller) {
			for (let offset = 0; offset < bytes.length; offset += 1_000) {
				controller.enqueue(bytes.slice(offset, offset + 1_000));
			}
			controller.close();
		},
	});

	const split = spyOn(String.prototype, "split");
	try {
		const [head] = await jsonlStreamConsumer<Record<string, string>>({
			from,
			abortController: new AbortController(),
		});
		const scanned = split.mock.contexts.reduce<number>(
			(total, line) => total + String(line).length,
			0,
		);

		expect(head[0]).toBe(value);
		expect(scanned).toBeLessThan(body.length * 2);
	} finally {
		split.mockRestore();
	}
});
