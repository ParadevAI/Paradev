import { lazy, Suspense } from "react";

const Dithering = lazy(() =>
	import("@paper-design/shaders-react").then((mod) => ({
		default: mod.Dithering,
	})),
);

interface DitheredBackgroundProps {
	colors: readonly [string, string, string, string];
	speed: number;
	className?: string;
}

export function DitheredBackground({
	colors,
	speed,
	className = "",
}: DitheredBackgroundProps) {
	return (
		<div className={`${className} pointer-events-none mix-blend-screen`}>
			<Suspense fallback={null}>
				<Dithering
					colorBack="#00000000"
					colorFront={colors[0]}
					shape="warp"
					type="4x4"
					speed={speed}
					className="size-full"
					minPixelRatio={1}
				/>
			</Suspense>
		</div>
	);
}
