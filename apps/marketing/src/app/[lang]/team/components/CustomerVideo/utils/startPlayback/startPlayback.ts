export async function startPlayback(
	video: Pick<HTMLVideoElement, "error" | "load" | "play" | "focus">,
	trigger: { matches(selector: string): boolean },
) {
	if (video.error) video.load();
	try {
		await video.play();
	} catch {
		return false;
	}
	if (trigger.matches(":focus")) video.focus({ preventScroll: true });
	return true;
}
