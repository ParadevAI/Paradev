export function findNextKey(
	keyboard: HTMLElement,
	arrow: string,
): HTMLElement | undefined {
	const keys = Array.from(
		keyboard.querySelectorAll<HTMLElement>("[data-key]"),
	).filter((key) => key.offsetParent);
	const from = keys.indexOf(document.activeElement as HTMLElement);
	const current = keys[from];

	if (arrow === "ArrowRight") return keys[from + 1];
	if (arrow === "ArrowLeft") return keys[from - 1];
	if (!current || (arrow !== "ArrowDown" && arrow !== "ArrowUp")) return;

	const start = current.getBoundingClientRect();
	const distance = (key: HTMLElement) => {
		const { left, top } = key.getBoundingClientRect();
		return Math.abs(top - start.top) * 10 + Math.abs(left - start.left);
	};
	return keys
		.filter((key) => {
			const { top } = key.getBoundingClientRect();
			return arrow === "ArrowDown" ? top > start.top : top < start.top;
		})
		.sort((a, b) => distance(a) - distance(b))[0];
}
