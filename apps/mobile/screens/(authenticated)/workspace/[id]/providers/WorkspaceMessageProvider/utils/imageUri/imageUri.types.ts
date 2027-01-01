/** Base64 image bytes as a URI that the markdown renderer and the image viewer can open. */
export type ImageUri = (base64: string, extension: string) => Promise<string>;
