import { expect, mock, test } from "bun:test";
import { startPlayback } from "./startPlayback";

test("a second play reloads a failed source and moves focus only on success", async () => {
	const trigger = { matches: () => true };
	const video = {
		error: null as MediaError | null,
		focus: mock(),
		load() {
			this.error = null;
		},
		play: mock(async () => {
			if (video.play.mock.calls.length === 1) {
				video.error = { code: 4 } as MediaError;
			}
			if (video.error) throw new Error("Unavailable");
		}),
	};
	expect(await startPlayback(video, trigger)).toBe(false);
	expect(video.focus).not.toHaveBeenCalled();
	expect(await startPlayback(video, trigger)).toBe(true);
	expect(video.focus).toHaveBeenCalledTimes(1);
});

test("playback leaves focus alone if the user tabbed away while loading", async () => {
	let focused = true;
	const video = {
		error: null,
		load: mock(),
		play: async () => {},
		focus: mock(),
	};
	const playing = startPlayback(video, { matches: () => focused });
	focused = false;
	expect(await playing).toBe(true);
	expect(video.focus).not.toHaveBeenCalled();
});
