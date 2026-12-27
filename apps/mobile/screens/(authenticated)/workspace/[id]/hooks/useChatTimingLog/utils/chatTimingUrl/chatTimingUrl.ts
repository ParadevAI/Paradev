/** A request to the dev server, so a network dump shows each timing line on the same clock as the app's reads. */
export function chatTimingUrl({
	hostUri,
	label,
	at,
	ms,
}: {
	hostUri: string | undefined;
	label: string;
	at: number;
	ms: number | null;
}): string {
	const params = new URLSearchParams({ label, at: String(at) });
	if (ms !== null) params.set("ms", String(ms));
	return `http://${hostUri ?? "localhost:8081"}/__chat-timing?${params}`;
}
