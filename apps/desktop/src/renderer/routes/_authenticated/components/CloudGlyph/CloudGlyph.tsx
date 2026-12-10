import { cn } from "@superset/ui/utils";
import "./cloud-glyph.css";
import { buildCloudArcFrames, CLOUD_OUTLINE } from "./utils/cloudArcFrames";

const ARC_FRAME_COUNT = 120;
const ARC_FRAME_WIDTH = 16;
const ARC_STRIP_WIDTH = ARC_FRAME_COUNT * ARC_FRAME_WIDTH;
const CLOUD_ARC_FRAMES = buildCloudArcFrames({
	frames: ARC_FRAME_COUNT,
	frameWidth: ARC_FRAME_WIDTH,
	dashFraction: 0.26,
});

export type CloudGlyphState = "on" | "asleep" | "connecting";

/** The cloud mark for cloud workspaces, drawn on a 16px grid to sit with Lucide icons. */
export function CloudGlyph({
	className,
	state = "on",
}: {
	className?: string;
	state?: CloudGlyphState;
}) {
	const isConnecting = state === "connecting";
	return (
		<svg
			viewBox="1.5 1.2 13.5 13.5"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.1}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			data-state={state}
			className={className}
		>
			<path
				d={CLOUD_OUTLINE}
				className={cn(
					"cloud-glyph-outline",
					isConnecting && "opacity-35",
					state === "asleep" && "cloud-glyph-asleep",
				)}
			/>
			{isConnecting && (
				// Chromium runs a transform animation on the compositor only for an HTML box, not for an SVG element.
				<foreignObject width={ARC_FRAME_WIDTH} height={ARC_FRAME_WIDTH}>
					<div className="cloud-glyph-arc">
						<svg
							viewBox={`0 0 ${ARC_STRIP_WIDTH} ${ARC_FRAME_WIDTH}`}
							width={ARC_STRIP_WIDTH}
							height={ARC_FRAME_WIDTH}
							aria-hidden="true"
						>
							<path d={CLOUD_ARC_FRAMES} />
						</svg>
					</div>
				</foreignObject>
			)}
		</svg>
	);
}
