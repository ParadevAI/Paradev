export function imageMediaType(bytes: Uint8Array): string | null {
	const startsWith = (...signature: number[]) =>
		signature.every((byte, index) => bytes[index] === byte);
	if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
		return "image/png";
	}
	if (startsWith(0xff, 0xd8, 0xff)) return "image/jpeg";
	const ascii = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
	if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) {
		return "image/gif";
	}
	if (ascii.startsWith("RIFF") && ascii.slice(8) === "WEBP") {
		return "image/webp";
	}
	if (startsWith(0x00, 0x00, 0x01, 0x00)) return "image/x-icon";
	return null;
}
