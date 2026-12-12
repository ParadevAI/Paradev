import { fireEvent } from "storybook/test";

const STEP_PX = 6;
const FOLD_SETTLE_MS = 500;
const DROP_SETTLE_MS = 400;

const wait = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** The lane headers from top to bottom. */
export function laneOrder(root: HTMLElement, labels: string[]): string[] {
	return labels
		.map((label) => ({
			label,
			top:
				root
					.querySelector<HTMLElement>(`[aria-label="${label}"]`)
					?.getBoundingClientRect().top ?? Number.NaN,
		}))
		.sort((a, b) => a.top - b.top)
		.map((lane) => lane.label);
}

interface DragOptions {
	/**
	 * The pointer travel that is left, in pixels. It is read after the pickup,
	 * when the lanes have folded. `ghostTop` is the top of the drag overlay:
	 * the handle's place at pickup plus the pointer travel so far.
	 */
	travel: (ghostTop: number) => number;
}

/**
 * Drags with mouse events at real coordinates, so the sensors, the collision
 * detection and the layout of dnd-kit all run. It calls no drag handler.
 */
export async function dragWithMouse(
	handle: HTMLElement,
	{ travel }: DragOptions,
): Promise<void> {
	const rect = handle.getBoundingClientRect();
	const clientX = rect.left + Math.min(rect.width / 2, 40);
	const startY = rect.top + rect.height / 2;
	let clientY = startY;
	const moveTo = async (y: number) => {
		clientY = y;
		fireEvent.mouseMove(document, { clientX, clientY, buttons: 1 });
		await nextFrame();
	};

	fireEvent.mouseDown(handle, { clientX, clientY, button: 0, buttons: 1 });
	await moveTo(clientY + STEP_PX);
	await moveTo(clientY + STEP_PX);
	await wait(FOLD_SETTLE_MS);

	const end = clientY + travel(rect.top + clientY - startY);
	while (Math.abs(end - clientY) > STEP_PX) {
		await moveTo(clientY + Math.sign(end - clientY) * STEP_PX);
	}
	await moveTo(end);
	await moveTo(end + 1);
	await wait(DROP_SETTLE_MS);

	fireEvent.mouseUp(document, { clientX, clientY, button: 0 });
	await wait(DROP_SETTLE_MS);
}
