import { expect, fireEvent, waitFor, within } from "storybook/test";

const PICKUP_PX = 6;
const STEP_PX = 20;
const STABLE_FRAMES = 3;
const MAX_FRAMES = 120;

const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function untilStable(read: () => number): Promise<number> {
	let value = read();
	let stable = 0;
	for (let frame = 0; frame < MAX_FRAMES && stable < STABLE_FRAMES; frame++) {
		await nextFrame();
		const next = read();
		stable = next === value ? stable + 1 : 0;
		value = next;
	}
	if (stable < STABLE_FRAMES) throw new Error("The layout did not settle.");
	return value;
}

/** Checks once per frame, so a slow runner gets as many animation frames as a fast one. */
export async function expectWithinFrames(
	check: () => Promise<unknown>,
): Promise<void> {
	for (let frame = 0; ; frame++) {
		try {
			await check();
			return;
		} catch (error) {
			if (frame >= MAX_FRAMES) throw error;
			await nextFrame();
		}
	}
}

/** The lane headers from top to bottom. */
export function laneOrder(root: HTMLElement, labels: string[]): string[] {
	return labels
		.map((label) => {
			const header = root.querySelector<HTMLElement>(`[aria-label="${label}"]`);
			if (!header) throw new Error(`The ${label} lane has no header.`);
			return { label, top: header.getBoundingClientRect().top };
		})
		.sort((a, b) => a.top - b.top)
		.map((lane) => lane.label);
}

interface DragOptions {
	/** Text that the drag overlay shows. The drag is active when it is on the page twice. */
	ghostText: string;
	/**
	 * The pointer travel that is left, in pixels. It is read when the layout
	 * has settled after the pickup. `ghostTop` is the top of the drag overlay:
	 * the handle's place at pickup plus the pointer travel so far. `pointerY`
	 * is where the pointer is.
	 */
	travel: (ghostTop: number, pointerY: number) => number;
	/** Runs with the pointer still down at the end of the travel. */
	beforeDrop?: () => Promise<void>;
}

/**
 * Drags with mouse events at real coordinates, so the sensors, the collision
 * detection and the layout of dnd-kit all run. It calls no drag handler, and
 * it fails if the drag does not start.
 */
export async function dragWithMouse(
	handle: HTMLElement,
	{ ghostText, travel, beforeDrop }: DragOptions,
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
	await moveTo(startY + PICKUP_PX);
	await waitFor(() =>
		expect(
			within(document.body).getAllByText(ghostText).length,
		).toBeGreaterThan(1),
	);

	const left = await untilStable(() =>
		travel(rect.top + clientY - startY, clientY),
	);
	const end = clientY + left;
	while (Math.abs(end - clientY) > STEP_PX) {
		await moveTo(clientY + Math.sign(end - clientY) * STEP_PX);
	}
	await moveTo(end);
	await moveTo(end + 1);
	await nextFrame();
	await beforeDrop?.();

	fireEvent.mouseUp(document, { clientX, clientY, button: 0 });
}
