import {
	followFramePhase,
	snapStartedAnimationToStepGrid,
} from "../../lib/step-grid";
import { cn } from "../../lib/utils";

const CELL_PX = 3;
const GAP_PX = 1;
const DIAGONAL_DELAY_FRAMES = 2;

// One cell over the 1.2 s cycle, one entry per 50 ms frame, in thirds:
// fade in over 3 steps, hold, fade out over 3 steps, rest.
const CELL_OPACITY_THIRDS = [
	0, 1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
];
const FRAME_COUNT = CELL_OPACITY_THIRDS.length;

const GRID = {
	default: { columns: 3, className: "size-[11px]" },
	compact: { columns: 2, className: "size-[7px]" },
} as const;

export function buildFrameStrip(columns: number) {
	const frameSize = columns * CELL_PX + (columns - 1) * GAP_PX;
	const step = CELL_PX + GAP_PX;
	const rects: string[] = [];
	for (let frame = 0; frame < FRAME_COUNT; frame++) {
		for (let row = 0; row < columns; row++) {
			for (let column = 0; column < columns; column++) {
				const delay = (row + column) * DIAGONAL_DELAY_FRAMES;
				const thirds =
					CELL_OPACITY_THIRDS[(frame - delay + FRAME_COUNT) % FRAME_COUNT] ?? 0;
				if (thirds === 0) continue;
				rects.push(
					`<rect x="${frame * frameSize + column * step}" y="${row * step}" width="${CELL_PX}" height="${CELL_PX}" rx="0.5" fill-opacity="${(thirds / 3).toFixed(4)}"/>`,
				);
			}
		}
	}
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frameSize * FRAME_COUNT}" height="${frameSize}">${rects.join("")}</svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const FRAME_STRIPS = {
	default: buildFrameStrip(GRID.default.columns),
	compact: buildFrameStrip(GRID.compact.columns),
} as const;

interface WaveSpinnerProps {
	className?: string;
	size?: keyof typeof GRID;
}

export function WaveSpinner({ className, size = "default" }: WaveSpinnerProps) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative block shrink-0 overflow-hidden",
				GRID[size].className,
				className,
			)}
			onAnimationIteration={followFramePhase}
			onAnimationStart={snapStartedAnimationToStepGrid}
		>
			<span
				className="absolute inset-y-0 left-0 w-[2400%] animate-wave-frames bg-current"
				style={{ maskImage: FRAME_STRIPS[size], maskSize: "100% 100%" }}
			/>
		</span>
	);
}
