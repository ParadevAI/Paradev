const encoder = new TextEncoder();
const QUOTE = 0x22;
const COMMA = 0x2c;
const BACKSLASH = 0x5c;
const MAX_HEADER_BYTES = 128;
const MARKER = encoder.encode('"image_url":"data:');
const REMOVED_IMAGE = encoder.encode(
	"image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWgAAAAYAQAAAAD/y1oNAAABDElEQVR42u2Tv0rDUBTGvzZesSASpEIR4RbJ4BiKQwpKLzjlAQoODloXR1enBKylLhm66VIfRREkBTE+QloHfQNbueZzamgiDtK13/Rxzo/D+cMpEP9QEQt6ftpUgJoGqgCAL0Dhex+Rn8W1ZMQZ9UmSE5Jkg4k3myP0OHx2Ql196zXCrnMdSG7XS4Hpte1T2perMkfXWlGtRdu1+iNr3bVu2O251gXl7oB7Dy/Z2kU8CSQCogJfDNVmvIyyj9EdzsQYKP+a8hYwfOADMRzAARCjfq6OJgEAvOamNA2sHOgN1ZGPV4efnRLXKsftLW8JJxpNI9d36t5Tl1tEpu+pdlKX3P91ncLiG+akfwADab/EJwC6OwAAAABJRU5ErkJggg==",
);

function failureTable(pattern: Uint8Array): Int32Array {
	const table = new Int32Array(pattern.length);
	let k = 0;
	for (let i = 1; i < pattern.length; i++) {
		while (k > 0 && pattern[i] !== pattern[k]) k = table[k - 1] ?? 0;
		if (pattern[i] === pattern[k]) k++;
		table[i] = k;
	}
	return table;
}

const FAILURE = failureTable(MARKER);

export interface DropResult {
	images: number;
	bytes: number;
}

/**
 * Replaces the oldest inline base64 image data URLs of a Responses API body
 * with a small "image removed" PNG until at least `bytesToDrop` bytes are gone.
 */
export function dropOldestImages(
	bytesToDrop: number,
	onDone?: (result: DropResult) => void,
): TransformStream<Uint8Array, Uint8Array> {
	let state: "search" | "header" | "skip" = "search";
	let matched = 0;
	let header: number[] = [];
	let skipped = 0;
	const result: DropResult = { images: 0, bytes: 0 };
	const done = () => state === "search" && result.bytes >= bytesToDrop;

	return new TransformStream({
		transform(chunk, controller) {
			let keepFrom = 0;
			let i = 0;
			while (i < chunk.length && !done()) {
				if (state === "skip") {
					const end = chunk.indexOf(QUOTE, i);
					if (end === -1) {
						skipped += chunk.length - i;
						keepFrom = i = chunk.length;
						break;
					}
					skipped += end - i;
					result.bytes += header.length + 1 + skipped - REMOVED_IMAGE.length;
					result.images++;
					state = "search";
					keepFrom = i = end;
					continue;
				}
				const byte = chunk[i] as number;
				if (state === "header") {
					if (byte === COMMA) {
						const mediaType = new TextDecoder().decode(Uint8Array.from(header));
						if (mediaType.endsWith(";base64")) {
							controller.enqueue(REMOVED_IMAGE.slice());
							state = "skip";
							skipped = 0;
							keepFrom = i = i + 1;
							continue;
						}
					}
					if (
						byte === COMMA ||
						byte === QUOTE ||
						byte === BACKSLASH ||
						header.length >= MAX_HEADER_BYTES
					) {
						controller.enqueue(Uint8Array.from(header));
						state = "search";
						keepFrom = i;
						continue;
					}
					header.push(byte);
					keepFrom = ++i;
					continue;
				}
				while (matched > 0 && byte !== MARKER[matched]) {
					matched = FAILURE[matched - 1] ?? 0;
				}
				if (byte === MARKER[matched]) matched++;
				i++;
				if (matched === MARKER.length) {
					matched = 0;
					controller.enqueue(chunk.subarray(keepFrom, i));
					state = "header";
					header = [];
					keepFrom = i;
				}
			}
			if (keepFrom < chunk.length) controller.enqueue(chunk.subarray(keepFrom));
		},
		flush(controller) {
			if (state === "header") controller.enqueue(Uint8Array.from(header));
			onDone?.(result);
		},
	});
}
