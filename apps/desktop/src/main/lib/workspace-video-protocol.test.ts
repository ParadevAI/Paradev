import { expect, mock, test } from "bun:test";
import { VIDEO_CHUNK_BYTES } from "shared/workspace-video";
import { videoResponse } from "./workspace-video-protocol";

function request(range?: string) {
	return new Request("paradev-video://clip/", {
		headers: range ? { Range: range } : {},
	});
}
const video = {
	size: 12,
	mime: "video/mp4",
	onError: () => {},
	read: async (offset: number, length: number) =>
		Uint8Array.from({ length }, (_, i) => offset + i),
};

test("seeks using inclusive byte offsets and serves the tail of a video", async () => {
	const response = videoResponse(request("bytes=3-5"), video);
	expect(response.status).toBe(206);
	expect(response.headers.get("Content-Range")).toBe("bytes 3-5/12");
	expect(response.headers.get("Content-Length")).toBe("3");
	expect([...(await response.bytes())]).toEqual([3, 4, 5]);
	for (const range of ["bytes=10-", "bytes=10-24", "bytes=-2"]) {
		expect([...(await videoResponse(request(range), video).bytes())]).toEqual([
			10, 11,
		]);
	}
});

test("invalid and unsatisfiable ranges do not read the file", () => {
	for (const range of [
		"bytes=12-",
		"bytes=5-2",
		"bytes=-",
		"bytes=1-2,5-8",
		"bytes=-0",
	]) {
		const response = videoResponse(request(range), video);
		expect(response.status).toBe(416);
		expect(response.headers.get("Content-Range")).toBe("bytes */12");
	}
});

test("a full request streams bounded chunks from the host", async () => {
	const reads: number[][] = [];
	const response = videoResponse(request(), {
		...video,
		size: VIDEO_CHUNK_BYTES + 3,
		read: async (offset, length) => {
			reads.push([offset, length]);
			return new Uint8Array(length);
		},
	});
	expect(response.status).toBe(200);
	expect((await response.bytes()).length).toBe(VIDEO_CHUNK_BYTES + 3);
	expect(reads).toEqual([
		[0, VIDEO_CHUNK_BYTES],
		[VIDEO_CHUNK_BYTES, 3],
	]);
});

test("abandoning a range cancels its outstanding read", async () => {
	const onError = mock(() => {});
	const started = Promise.withResolvers<AbortSignal>();
	const response = videoResponse(request("bytes=0-2"), {
		...video,
		onError,
		read: async (_, length, signal) => {
			started.resolve(signal);
			await new Promise<void>((resolve) =>
				signal.addEventListener("abort", () => resolve(), { once: true }),
			);
			return new Uint8Array(length);
		},
	});
	if (!response.body) throw new Error("Missing video stream");
	const reader = response.body.getReader();
	const result = reader.read();
	const signal = await started.promise;
	await reader.cancel();
	expect(signal.aborted).toBe(true);
	expect((await result).done).toBe(true);
	expect(onError).not.toHaveBeenCalled();
});

test("a failed range notifies the player even if Chromium keeps buffering", async () => {
	const onError = mock(() => {});
	const response = videoResponse(request(), {
		...video,
		onError,
		read: async () => {
			throw new Error("Changed during playback");
		},
	});
	await expect(response.bytes()).rejects.toThrow("Changed during playback");
	expect(onError).toHaveBeenCalledTimes(1);
});
