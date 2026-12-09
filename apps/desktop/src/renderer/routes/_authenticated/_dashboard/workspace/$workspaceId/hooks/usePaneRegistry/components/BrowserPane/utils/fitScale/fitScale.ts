interface Size {
	width: number;
	height: number;
}

const MIN_SCALE = 0.01;

/**
 * The largest scale, at most 1, at which `content` fits inside `container`.
 * Never below 0.01, which device emulation needs.
 */
export function fitScale(content: Size, container: Size): number {
	if (container.width <= 0 || container.height <= 0) return 1;
	const scale = Math.min(
		1,
		container.width / content.width,
		container.height / content.height,
	);
	return Math.max(MIN_SCALE, Math.floor(scale * 100) / 100);
}
