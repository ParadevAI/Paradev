interface Size {
	width: number;
	height: number;
}

/** The largest scale, at most 1, at which `content` fits inside `container`. */
export function fitScale(content: Size, container: Size): number {
	if (container.width <= 0 || container.height <= 0) return 1;
	const scale = Math.min(
		1,
		container.width / content.width,
		container.height / content.height,
	);
	return Math.floor(scale * 100) / 100;
}
