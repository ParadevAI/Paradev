"use client";

import { Trans } from "@lingui/react/macro";
import {
	Carousel,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "@superset/ui/carousel";
import { useState } from "react";
import { TestimonialCard } from "./components/TestimonialCard";
import { TESTIMONIALS } from "./constants";

const arrowStyle =
	"static size-10 translate-y-0 border-foreground/15 bg-card shadow-xs transition-transform active:scale-95 pointer-coarse:size-11";

export function WallOfLoveSection() {
	const [showAll, setShowAll] = useState(false);
	const count = TESTIMONIALS.length;

	return (
		<section className="mx-auto w-full max-w-7xl px-6 py-14 sm:px-8 sm:py-24">
			<Carousel
				aria-labelledby="testimonials-heading"
				opts={{
					align: "start",
					loop: true,
					breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
				}}
			>
				<div className="mb-8 flex flex-wrap items-center justify-between gap-4">
					<h2 id="testimonials-heading" className="display-heading max-w-3xl">
						<Trans>What builders say about Paradev</Trans>
					</h2>
					<div className="flex items-center gap-2">
						<button
							type="button"
							aria-expanded={showAll}
							onClick={() => setShowAll(!showAll)}
							className="site-button site-button-secondary mr-1"
						>
							{showAll ? (
								<Trans>Show less</Trans>
							) : (
								<Trans>Show all {count}</Trans>
							)}
						</button>
						{!showAll && (
							<>
								<CarouselPrevious className={arrowStyle} />
								<CarouselNext className={arrowStyle} />
							</>
						)}
					</div>
				</div>
				{showAll ? (
					<div className="columns-1 gap-4 md:columns-2 lg:columns-3">
						{TESTIMONIALS.map((testimonial) => (
							<div key={testimonial.id} className="mb-4 break-inside-avoid">
								<TestimonialCard testimonial={testimonial} />
							</div>
						))}
					</div>
				) : (
					<CarouselContent className="touch-pan-y active:cursor-grabbing">
						{TESTIMONIALS.map((testimonial) => (
							<CarouselItem
								key={testimonial.id}
								className="md:basis-1/2 lg:basis-1/3"
							>
								<TestimonialCard testimonial={testimonial} />
							</CarouselItem>
						))}
					</CarouselContent>
				)}
			</Carousel>
		</section>
	);
}
