function svgDataUrl(width: number, height: number, fill: string): string {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${fill}"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 4}" fill="white" fill-opacity="0.6"/></svg>`;
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const BANNER = {
	dataUrl: svgDataUrl(1200, 630, "#2563eb"),
	width: 1200,
	height: 630,
};
export const SQUARE = {
	dataUrl: svgDataUrl(256, 256, "#16a34a"),
	width: 256,
	height: 256,
};
export const ICON = svgDataUrl(32, 32, "#d97706");
export const BROKEN_IMAGE = "data:image/png;base64,bm90LWFuLWltYWdl";

export const LONG_URL = `https://docs.example.com/relay/backoff/${"exponential-backoff-with-jitter-".repeat(4)}ceiling?tab=desktop`;
export const UNBROKEN = `sk_live_${"0123456789abcdef".repeat(12)}`;

export const PREVIEW = {
	title: "Reconnect backoff in the relay",
	description:
		"How the relay and the desktop app agree on reconnect delays, with jitter, a ceiling and the legacy close code.",
	iconDataUrl: ICON,
	image: BANNER,
};
