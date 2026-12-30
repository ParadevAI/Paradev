import { BlockList, isIP } from "node:net";
import { CLOUDFLARE_IPV4_RANGES, CLOUDFLARE_IPV6_RANGES } from "./constants";

type HeaderReader = {
	get(name: string): string | null;
};

const cloudflareRanges = new BlockList();
for (const [ranges, type] of [
	[CLOUDFLARE_IPV4_RANGES, "ipv4"],
	[CLOUDFLARE_IPV6_RANGES, "ipv6"],
] as const) {
	for (const range of ranges) {
		const [network = "", prefix = ""] = range.split("/");
		cloudflareRanges.addSubnet(network, Number(prefix), type);
	}
}

function firstHeaderValue(value: string | null): string | null {
	return value?.split(",")[0]?.trim() || null;
}

function isCloudflareAddress(ip: string): boolean {
	const version = isIP(ip);
	if (version === 0) return false;
	return cloudflareRanges.check(ip, version === 4 ? "ipv4" : "ipv6");
}

/**
 * The address that connected to the platform, or the visitor behind it when
 * that address is a Cloudflare edge. `cf-connecting-ip` is set by the
 * visitor on any request that does not pass through Cloudflare.
 */
export function getClientIp(requestHeaders: HeaderReader): string | null {
	const peer =
		firstHeaderValue(requestHeaders.get("x-real-ip")) ??
		firstHeaderValue(requestHeaders.get("x-vercel-forwarded-for")) ??
		firstHeaderValue(requestHeaders.get("x-forwarded-for"));
	if (!peer) return null;
	if (!isCloudflareAddress(peer)) return peer;
	const visitor = firstHeaderValue(requestHeaders.get("cf-connecting-ip"));
	return visitor && isIP(visitor) !== 0 ? visitor : peer;
}
