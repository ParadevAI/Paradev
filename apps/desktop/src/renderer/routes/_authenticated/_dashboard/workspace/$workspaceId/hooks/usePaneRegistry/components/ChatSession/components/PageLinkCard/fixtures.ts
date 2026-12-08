const thumbnail = (fill: string) =>
	`data:image/svg+xml;charset=utf-8,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="100%" height="100%" fill="${fill}"/><rect x="24" y="24" width="220" height="18" fill="white" fill-opacity="0.7"/></svg>`,
	)}`;

export const PAGE_THUMBNAIL = thumbnail("#2563eb");
export const BROKEN_THUMBNAIL = "data:image/png;base64,bm90LWFuLWltYWdl";
export const UNBROKEN = `relay-backoff-${"with-jitter-and-ceiling-".repeat(6)}plan`;

export const PAGE = {
	title: "Relay reconnect plan",
	description: "Backoff, jitter and the legacy close code, step by step",
	updatedAt: new Date("2026-12-04T17:00:00.000Z"),
	thumbnailUrl: PAGE_THUMBNAIL,
};
