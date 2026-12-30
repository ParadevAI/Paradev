"use client";

import { Trans } from "@lingui/react/macro";
import {
	Carousel,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "@superset/ui/carousel";
import { TestimonialCard } from "./components/TestimonialCard";
import { TESTIMONIALS } from "./constants";

const arrowStyle =
	"static size-[2.375rem] translate-y-0 rounded-[10px] border-border bg-card! shadow-none hover:border-foreground/25 transition-transform active:scale-95 pointer-coarse:size-11";

export function WallOfLoveSection() {
	return (
		<section className="overflow-x-clip pt-20 sm:pt-[9.375rem]">
			<Carousel
				aria-labelledby="testimonials-heading"
				className="mx-auto w-full max-w-7xl px-5 sm:px-8 [&>[data-slot=carousel-content]]:overflow-visible"
				opts={{
					align: "start",
					loop: true,
					breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
				}}
			>
				<div className="mb-9 flex flex-wrap items-end justify-between gap-4">
					<div>
						<p className="mb-3.5 text-sm">
							<Trans>Builders</Trans>
						</p>
						<h2 id="testimonials-heading" className="display-heading">
							<Trans>What builders say about Paradev</Trans>
						</h2>
					</div>
					<div className="flex items-center gap-2">
						<CarouselPrevious className={arrowStyle} />
						<CarouselNext className={arrowStyle} />
					</div>
				</div>
				<CarouselContent className="-ml-3 touch-pan-y active:cursor-grabbing">
					{TESTIMONIALS.map((testimonial) => (
						<CarouselItem
							key={testimonial.id}
							className="basis-[88%] pl-3 md:basis-1/2 lg:basis-1/3"
						>
							<TestimonialCard testimonial={testimonial} />
						</CarouselItem>
					))}
				</CarouselContent>
			</Carousel>
		</section>
	);
}
