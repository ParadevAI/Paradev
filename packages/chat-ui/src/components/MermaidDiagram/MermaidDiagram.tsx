import { cn } from "@superset/ui/utils";
import "./mermaid-diagram.css";

/** A drawn diagram at its natural size, fit to the width; a click hands it to the caller to show large. */
export function MermaidDiagram({
	className,
	label,
	onExpand,
	svg,
}: {
	svg: string;
	label: string;
	onExpand?: () => void;
	className?: string;
}) {
	return (
		<figure className={cn("relative", className)}>
			<div
				className="[&_svg]:mx-auto [&_svg]:block [&_svg]:h-auto [&_svg]:w-auto [&_svg]:max-w-full"
				// biome-ignore lint/security/noDangerouslySetInnerHtml: the renderer escapes labels and the markup passed through sanitizeSvg
				dangerouslySetInnerHTML={{ __html: svg }}
			/>
			<button
				aria-label={label}
				className="absolute inset-0 cursor-zoom-in rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
				onClick={onExpand}
				type="button"
			/>
		</figure>
	);
}
