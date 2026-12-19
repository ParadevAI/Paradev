/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { type DropResult, dropOldestImages } from "./dropOldestImages";

const image = (fill: string, bytes: number) =>
	`data:image/png;base64,${fill.repeat(bytes)}`;

function codexBody(images: string[]): string {
	return JSON.stringify({
		model: "gpt-test",
		instructions: 'Never touch \\"image_url\\":\\"data: in text',
		input: [
			{
				type: "message",
				role: "user",
				content: [
					{ type: "input_text", text: 'a "image_url":"data:x" look-alike' },
					{ type: "input_image", image_url: images[0], detail: "high" },
				],
			},
			{
				type: "function_call_output",
				call_id: "call_1",
				output: images
					.slice(1)
					.map((url) => ({ type: "input_image", image_url: url })),
			},
		],
		stream: true,
	});
}

async function run(body: string, bytesToDrop: number, chunkSize: number) {
	const bytes = new TextEncoder().encode(body);
	let done: DropResult | undefined;
	const source = new ReadableStream<Uint8Array>({
		start(controller) {
			for (let at = 0; at < bytes.length; at += chunkSize) {
				controller.enqueue(bytes.slice(at, at + chunkSize));
			}
			controller.close();
		},
	});
	const out = await new Response(
		source.pipeThrough(
			dropOldestImages(bytesToDrop, (result) => {
				done = result;
			}),
		),
	).text();
	return { out, done };
}

function imageUrls(body: string): string[] {
	const parsed = JSON.parse(body) as {
		input: Array<{
			image_url?: string;
			content?: Array<{ image_url?: string }>;
			output?: Array<{ image_url?: string }>;
		}>;
	};
	return parsed.input.flatMap((item) =>
		[item, ...(item.content ?? []), ...(item.output ?? [])].flatMap((part) =>
			part.image_url ? [part.image_url] : [],
		),
	);
}

describe("dropOldestImages", () => {
	const images = [image("A", 4000), image("B", 4000), image("C", 4000)];
	const body = codexBody(images);

	for (const chunkSize of [1, 3, 7, 64, 1_000_000]) {
		test(`drops only the oldest images it needs, in chunks of ${chunkSize}`, async () => {
			const { out, done } = await run(body, 5000, chunkSize);

			const urls = imageUrls(out);
			expect(urls[0]).toStartWith("data:image/png;base64,iVBOR");
			expect(urls[1]).toStartWith("data:image/png;base64,iVBOR");
			expect(urls[2]).toBe(images[2] as string);
			expect(done?.images).toBe(2);
			expect(body.length - out.length).toBe(done?.bytes as number);
			expect(done?.bytes).toBeGreaterThanOrEqual(5000);
			expect(out).toContain('a \\"image_url\\":\\"data:x\\" look-alike');
		});
	}

	test("leaves a data URL that is not base64 unchanged", async () => {
		const svg = JSON.stringify({
			input: [
				{
					type: "input_image",
					image_url: 'data:image/svg+xml;utf8,<svg a="b"/>',
				},
				{ type: "input_image", image_url: images[0] },
			],
		});

		for (const chunkSize of [1, 5, 1_000_000]) {
			const { out, done } = await run(svg, 1, chunkSize);

			expect(imageUrls(out)[0]).toBe('data:image/svg+xml;utf8,<svg a="b"/>');
			expect(imageUrls(out)[1]).toStartWith("data:image/png;base64,iVBOR");
			expect(done?.images).toBe(1);
		}
	});

	test("leaves a body unchanged when nothing has to go", async () => {
		const { out, done } = await run(body, 0, 64);

		expect(out).toBe(body);
		expect(done).toEqual({ images: 0, bytes: 0 });
	});
});
