import { Trans } from "@lingui/react/macro";
import { TestimonialCard } from "./components/TestimonialCard";
import { FEATURED_TESTIMONIALS } from "./constants";

export function WallOfLoveSection() {
	return (
		<section className="paper bg-fog text-foreground py-20 lg:py-24">
			<div className="line-shell">
				<h2 className="line-heading mb-12 max-w-[8.4em] lg:mb-16">
					<Trans>What builders say about Paradev</Trans>
				</h2>
				<div className="grid items-start gap-[1.125rem] md:grid-cols-2 lg:grid-cols-3">
					{FEATURED_TESTIMONIALS.map((column) => (
						<div
							key={column[0]?.id}
							className="grid gap-[1.125rem] md:last:col-span-2 lg:last:col-span-1"
						>
							{column.map((testimonial) => (
								<TestimonialCard
									key={testimonial.id}
									testimonial={testimonial}
								/>
							))}
						</div>
					))}
				</div>
			</div>
		</section>
	);
}
