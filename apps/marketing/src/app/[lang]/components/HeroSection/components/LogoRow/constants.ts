import { CLIENT_LOGOS } from "@/lib/client-logos";

const ASPECT_RATIOS: Record<string, number> = {
	nvidia: 5.332,
	microsoft: 4.689,
	adobe: 3.795,
	salesforce: 1.438,
	atlassian: 3.599,
	datadog: 2,
	mistral: 5.613,
	ramp: 3.692,
	bytedance: 5.796,
	monday: 5.494,
	wix: 2.5,
	grab: 2.817,
	toss: 2.824,
	"cfo-ai": 3.226,
};

/** Narrow screens cut the row short, so the best-known names come first. */
const ORDER = Object.keys(ASPECT_RATIOS);

export const LOGOS = CLIENT_LOGOS.flatMap((client) => {
	const aspectRatio = ASPECT_RATIOS[client.name];
	return aspectRatio ? [{ ...client, aspectRatio }] : [];
}).sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name));
