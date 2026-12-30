const MIN_OFFSET = 5;
const MIN_DISTANCE = 60;
const MIN_VELOCITY = 500;

interface SwipeEnd {
	open: boolean;
	translationX: number;
	velocityX: number;
	canceled: boolean;
}

/** Whether the drawer is open after a swipe ends: a flick or a long enough drag decides, anything less keeps `open`. */
export function settleSwipe({
	open,
	translationX,
	velocityX,
	canceled,
}: SwipeEnd): boolean {
	"worklet";
	if (canceled) return open;
	const distance = Math.abs(translationX);
	const flicked = distance > MIN_OFFSET && Math.abs(velocityX) > MIN_VELOCITY;
	if (!flicked && distance <= MIN_DISTANCE) return open;
	return (velocityX === 0 ? translationX : velocityX) > 0;
}
