import { cn } from "@superset/ui/utils";
import "./cloud-glyph.css";

const CLOUD_OUTLINE =
	"M4.5 12.5h7a3 3 0 0 0 .4-5.97A4 4 0 0 0 4.2 7.6A2.5 2.5 0 0 0 4.5 12.5Z";

export type CloudGlyphState = "on" | "asleep" | "connecting";

function CloudOutline({
	className,
	pathClassName,
	state,
}: {
	className?: string;
	pathClassName?: string;
	state?: CloudGlyphState;
}) {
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
			<path d={CLOUD_OUTLINE} className={pathClassName} />
		</svg>
	);
}

/** The cloud mark for cloud workspaces, drawn on a 16px grid to sit with Lucide icons. */
export function CloudGlyph({
	className,
	state = "on",
}: {
	className?: string;
	state?: CloudGlyphState;
}) {
	if (state !== "connecting") {
		return (
			<CloudOutline
				className={className}
				pathClassName={cn(
					"cloud-glyph-outline",
					state === "asleep" && "cloud-glyph-asleep",
				)}
				state={state}
			/>
		);
	}
	return (
		<span
			aria-hidden="true"
			data-state={state}
			className={cn("relative block shrink-0", className)}
		>
			<CloudOutline
				className="absolute inset-0 size-full"
				pathClassName="cloud-glyph-outline opacity-35"
			/>
			<span className="cloud-glyph-arc">
				<span className="cloud-glyph-arc-shape">
					<CloudOutline className="size-full" />
				</span>
			</span>
		</span>
	);
}
