import { expect, mock, test } from "bun:test";
import { prepareVideo } from "./openVideo";

function videoFixture() {
	const folder = { kind: "directory" };
	const file = {
		kind: "file",
		absolutePath: "/workspace/out/demo.mp4",
		size: 3,
		revision: "initial",
	};
	const read = mock(async () => ({
		kind: "bytes",
		content: "YWJj",
		byteLength: 3,
		revision: "initial",
	}));
	const client = {
		filesystem: {
			getMetadata: {
				query: async ({ absolutePath }: { absolutePath: string }) =>
					absolutePath === file.absolutePath ? file : folder,
			},
			readFile: { query: read },
		},
	} as unknown as Parameters<typeof prepareVideo>[0]["client"];
	return {
		folder,
		file,
		read,
		video: prepareVideo({
			client,
			workspaceId: "cloud",
			root: "/workspace",
			path: "out/demo.mp4",
			signal: new AbortController().signal,
		}),
	};
}

test("switching a video directory to a symlink stops the next read", async () => {
	const fixture = videoFixture();
	const video = await fixture.video;
	fixture.folder.kind = "symlink";
	await expect(video.read(0, 3)).rejects.toThrow("Invalid workspace video");
	expect(fixture.read).not.toHaveBeenCalled();
});

test("a same-size rewrite during a range read discards the chunk", async () => {
	const fixture = videoFixture();
	const video = await fixture.video;
	fixture.read.mockImplementationOnce(async () => {
		fixture.file.revision = "changed";
		return {
			kind: "bytes",
			content: "ZGVm",
			byteLength: 3,
			revision: "initial",
		};
	});
	await expect(video.read(0, 3)).rejects.toThrow(
		"Video changed during playback",
	);
});
