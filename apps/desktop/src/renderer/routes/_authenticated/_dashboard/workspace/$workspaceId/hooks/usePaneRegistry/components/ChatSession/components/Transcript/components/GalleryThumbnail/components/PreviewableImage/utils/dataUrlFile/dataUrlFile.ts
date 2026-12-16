/** `type` is the image's own; a data URL read back from a blob may not name one. */
export function dataUrlFile(src: string, name: string, type: string): File {
	const binary = atob(src.slice(src.indexOf(",") + 1));
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index++)
		bytes[index] = binary.charCodeAt(index);
	return new File([bytes], name, { type });
}
