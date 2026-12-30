import { imageDataUri } from "@/lib/image-data-uri";
import type { ImageUri } from "./imageUri.types";

export const imageUri: ImageUri = async (base64, extension) =>
	imageDataUri(base64, extension);
