export function DrawnCheck() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={2.5}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="size-5 shrink-0 text-emerald-500"
		>
			<path
				d="M5 12.5l4.5 4.5L19 7.5"
				pathLength={1}
				strokeDasharray={1}
				className="animate-draw-check motion-reduce:animate-none"
			/>
		</svg>
	);
}
