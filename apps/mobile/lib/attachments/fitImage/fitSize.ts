import {
	MAX_AGENT_IMAGE_BYTES,
	MAX_AGENT_IMAGE_EDGE,
} from "@superset/shared/attachment-limits";

export interface ImageSize {
	width: number;
	height: number;
}

const MAX_SHRINKS = 3;
const SHRINK_HEADROOM = 0.9;

/** The size that brings the longer edge inside the cap; null when it already is. */
export function fitWithinEdge(
	size: ImageSize,
	maxEdge = MAX_AGENT_IMAGE_EDGE,
): ImageSize | null {
	const longest = Math.max(size.width, size.height);
	if (longest <= maxEdge) return null;
	return scaled(size, maxEdge / longest, Math.round);
}

/**
 * Encodes at `size`, then smaller until the result is inside `maxBytes`. Gives
 * the last attempt when it runs out of tries.
 */
export async function encodeWithinBytes<Encoded extends { size: number }>(
	size: ImageSize,
	encode: (size: ImageSize) => Promise<Encoded>,
	discard: (encoded: Encoded) => void,
	maxBytes = MAX_AGENT_IMAGE_BYTES,
): Promise<Encoded> {
	let target = size;
	for (let shrinks = 0; ; shrinks += 1) {
		const encoded = await encode(target);
		if (encoded.size <= maxBytes || shrinks === MAX_SHRINKS) return encoded;
		// Encoded size follows pixel count, so each edge takes the square root.
		const next = scaled(
			target,
			Math.sqrt(maxBytes / encoded.size) * SHRINK_HEADROOM,
			Math.floor,
		);
		if (next.width === target.width && next.height === target.height) {
			return encoded;
		}
		discard(encoded);
		target = next;
	}
}

function scaled(
	size: ImageSize,
	scale: number,
	round: (value: number) => number,
): ImageSize {
	return {
		width: Math.max(1, round(size.width * scale)),
		height: Math.max(1, round(size.height * scale)),
	};
}
