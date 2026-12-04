import type { AdProofPoint } from "../../../../ad-copy";
import { AdMediaFrame } from "../AdMediaFrame";

export function AdProofPoints({ points }: { points: AdProofPoint[] }) {
	return (
		<section
			aria-label="What you get"
			className="border-border border-t py-14 sm:py-20"
		>
			<ul className="mx-auto grid max-w-7xl gap-12 px-6 sm:px-8 md:grid-cols-3 md:gap-8">
				{points.map((point) => (
					<li key={point.title}>
						<AdMediaFrame
							media={point.media}
							sizes="(min-width: 1280px) 600px, (min-width: 768px) 46vw, 150vw"
							className="aspect-[16/10]"
						/>
						<h2 className="mt-5 font-medium text-foreground text-xl tracking-tight">
							{point.title}
						</h2>
						<p className="mt-2 text-muted-foreground leading-relaxed">
							{point.description}
						</p>
					</li>
				))}
			</ul>
		</section>
	);
}
