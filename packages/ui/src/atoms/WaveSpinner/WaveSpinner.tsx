import { cn } from "../../lib/utils";

const DIAGONAL_DELAY_MS = 100;

const GRID = {
	default: {
		columns: 3,
		className:
			"size-[11px] grid-cols-[repeat(3,3px)] grid-rows-[repeat(3,3px)]",
	},
	compact: {
		columns: 2,
		className: "size-[7px] grid-cols-[repeat(2,3px)] grid-rows-[repeat(2,3px)]",
	},
} as const;

function buildCells(columns: number) {
	return Array.from({ length: columns * columns }, (_, index) => ({
		id: index,
		diagonal: Math.floor(index / columns) + (index % columns),
	}));
}

const CELLS = {
	default: buildCells(GRID.default.columns),
	compact: buildCells(GRID.compact.columns),
} as const;

interface WaveSpinnerProps {
	className?: string;
	size?: keyof typeof GRID;
}

// CSS-driven: a JS frame timer re-rendered React 20x/s per spinner and froze
// with the main thread.
export function WaveSpinner({ className, size = "default" }: WaveSpinnerProps) {
	return (
		<span
			aria-hidden="true"
			className={cn("grid shrink-0 gap-px", GRID[size].className, className)}
		>
			{CELLS[size].map((cell) => (
				<span
					key={cell.id}
					className="animate-wave-cell rounded-[0.5px] bg-current"
					style={{ animationDelay: `${cell.diagonal * DIAGONAL_DELAY_MS}ms` }}
				/>
			))}
		</span>
	);
}
