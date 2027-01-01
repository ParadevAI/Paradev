import {
	CryptoDigestAlgorithm,
	digestStringAsync,
	randomUUID,
} from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import type { ImageUri } from "./imageUri.types";

/** Named by content: native image caches go by URI, and an agent can overwrite the image it showed. */
export const imageUri: ImageUri = async (base64, extension) => {
	const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, base64);
	const directory = new Directory(Paths.cache, "message-images");
	directory.create({ idempotent: true, intermediates: true });
	const file = new File(directory, `${hash}.${extension}`);
	if (!file.exists) {
		const partial = new File(directory, `${randomUUID()}.part`);
		await partial.write(base64, { encoding: "base64" });
		await partial.move(file, { overwrite: true });
	}
	return file.uri;
};
