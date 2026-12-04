import { TrustedBySection } from "@/app/[lang]/components/TrustedBySection";
import type { Testimonial } from "@/app/[lang]/components/WallOfLoveSection/constants";
import { QuoteCard } from "./components/QuoteCard";

export function AdProofStrip({
	testimonials,
}: {
	testimonials: Testimonial[];
}) {
	return (
		<section className="border-border border-t">
			<TrustedBySection />
			<ul className="mx-auto grid max-w-7xl gap-4 px-6 pb-14 sm:px-8 sm:pb-20 md:grid-cols-3">
				{testimonials.map((testimonial) => (
					<li key={testimonial.id}>
						<QuoteCard testimonial={testimonial} />
					</li>
				))}
			</ul>
		</section>
	);
}
