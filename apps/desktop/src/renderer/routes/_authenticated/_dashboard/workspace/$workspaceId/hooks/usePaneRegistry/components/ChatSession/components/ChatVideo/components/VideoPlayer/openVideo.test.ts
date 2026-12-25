import { expect, mock, test } from "bun:test";
import { VIDEO_CHUNK_BYTES } from "shared/workspace-video";
import { prepareVideo } from "./openVideo";

const meta = { size: VIDEO_CHUNK_BYTES + 3, revision: "initial" };
function videoFixture() {
	const abort = new AbortController();
	const query = mock(async ({ range }: { range?: unknown }) => ({
		...meta,
		content: range ? "YWJj" : null,
	}));
	const client = {
		filesystem: { readChatVideo: { query } },
	} as unknown as Parameters<typeof prepareVideo>[0]["client"];
	const input = { workspaceId: "cloud", path: "out/demo.mp4" };
	return {
		query,
		abort,
		input,
		prepare: () => prepareVideo({ ...input, client, signal: abort.signal }),
	};
}

test("reads the requested range bound to the selected revision", async () => {
	const fixture = videoFixture();
	const video = await fixture.prepare();
	expect(await video.read(0, 3, 1)).toBe("YWJj");
	expect(fixture.query).toHaveBeenLastCalledWith(
		{ ...fixture.input, range: { offset: 0, length: 3, revision: "initial" } },
		{ signal: expect.any(AbortSignal) },
	);
});

test("invalid ranges never reach the host", async () => {
	const fixture = videoFixture();
	const video = await fixture.prepare();
	for (const [offset, length] of [
		[-1, 1],
		[0, 0],
		[0, VIDEO_CHUNK_BYTES + 1],
		[meta.size, 1],
		[1.5, 3],
		[0, NaN],
	] as const)
		await expect(video.read(offset, length, 1)).rejects.toThrow(
			"Invalid video range",
		);
	expect(fixture.query).toHaveBeenCalledTimes(1);
});

test("a new revision discards the chunk", async () => {
	const fixture = videoFixture();
	const video = await fixture.prepare();
	fixture.query.mockResolvedValueOnce({
		...meta,
		revision: "changed",
		content: "YWJj",
	});
	await expect(video.read(0, 3, 1)).rejects.toThrow(
		"Video changed during playback",
	);
});

test("a short read with the same base64 string length fails", async () => {
	const fixture = videoFixture();
	const video = await fixture.prepare();
	fixture.query.mockResolvedValueOnce({ ...meta, content: "YQ==" });
	await expect(video.read(0, 3, 1)).rejects.toThrow(
		"Video changed during playback",
	);
});

test("cancelling during metadata lookup prevents registration", async () => {
	const fixture = videoFixture();
	const video = fixture.prepare();
	fixture.abort.abort();
	await expect(video).rejects.toThrow();
});

test("closing playback prevents a new read and discards a pending chunk", async () => {
	const fixture = videoFixture();
	const video = await fixture.prepare();
	const pending = video.read(0, 3, 1);
	fixture.abort.abort();
	await expect(pending).rejects.toThrow();
	await expect(video.read(0, 3, 1)).rejects.toThrow();
	expect(fixture.query).toHaveBeenCalledTimes(2);
});

test("seeking cancels only the abandoned range", async () => {
	const video = await videoFixture().prepare();
	const stale = video.read(0, 3, 1);
	const current = video.read(3, 3, 2);
	video.cancel(1);
	await expect(stale).rejects.toThrow();
	expect(await current).toBe("YWJj");
});
