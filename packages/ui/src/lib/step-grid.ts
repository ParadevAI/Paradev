export const STEP_GRID_MS = 1000 / 60;

const FRAME_MS = STEP_GRID_MS / 2;
const PHASE_WEIGHT = 0.1;

type AnimationEventLike = { target: EventTarget; animationName: string };

function frameTime() {
	const time = document.timeline.currentTime;
	return typeof time === "number" ? time : undefined;
}

// Step changes sit half a 120 Hz frame from the frame phase, so jitter cannot
// hold a step for three frames. Moving a running animation restarts it.
export function createStepGrid(clock: () => number | undefined = frameTime) {
	let x = 0;
	let y = 0;
	let samples = 0;

	const observe = () => {
		const time = clock();
		if (time === undefined) return;
		const angle = (2 * Math.PI * time) / FRAME_MS;
		samples++;
		const weight = Math.max(PHASE_WEIGHT, 1 / samples);
		x += weight * (Math.cos(angle) - x);
		y += weight * (Math.sin(angle) - y);
	};

	const grid = () =>
		samples === 0
			? undefined
			: (Math.atan2(y, x) / (2 * Math.PI)) * FRAME_MS + FRAME_MS / 2;

	let anchorTime: number | undefined;
	let frameAnchor: number | undefined;
	const anchorForFrame = () => {
		const time = clock();
		if (time === undefined || time !== anchorTime) {
			observe();
			anchorTime = time;
			frameAnchor = grid();
		}
		return frameAnchor;
	};

	function onStart(event: AnimationEventLike) {
		const anchor = anchorForFrame();
		if (anchor === undefined) return;
		const target = event.target as Partial<Animatable>;
		for (const animation of target.getAnimations?.() ?? []) {
			if (
				!("animationName" in animation) ||
				animation.animationName !== event.animationName
			)
				continue;
			const start = animation.startTime;
			if (typeof start !== "number") continue;
			animation.startTime =
				start -
				(start -
					anchor -
					Math.round((start - anchor) / STEP_GRID_MS) * STEP_GRID_MS);
		}
	}

	return { onStart, onIteration: observe };
}

const shared = createStepGrid();
export const snapStartedAnimationToStepGrid = shared.onStart;
export const followFramePhase = shared.onIteration;
