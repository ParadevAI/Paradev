import { TESTIMONIALS } from "@/app/[lang]/components/WallOfLoveSection/constants";
import { FAQPageJsonLd } from "@/components/JsonLd";
import type { AdLandingCopy } from "../../ad-copy";
import { AdComparison } from "./components/AdComparison";
import { AdFaq } from "./components/AdFaq";
import { AdFinalCta } from "./components/AdFinalCta";
import { AdHero } from "./components/AdHero";
import { AdProofPoints } from "./components/AdProofPoints";
import { AdProofStrip } from "./components/AdProofStrip";

export function AdLanding({ copy }: { copy: AdLandingCopy }) {
	const testimonials = copy.testimonialIds.map((id) => {
		const testimonial = TESTIMONIALS.find((item) => item.id === id);
		if (!testimonial) throw new Error(`Unknown testimonial id: ${id}`);
		return testimonial;
	});

	return (
		<main className="flex flex-col bg-background">
			<FAQPageJsonLd items={copy.faq} />
			<AdHero copy={copy} />
			{copy.comparison && <AdComparison comparison={copy.comparison} />}
			<AdProofPoints points={copy.proofPoints} />
			<AdProofStrip testimonials={testimonials} />
			<AdFaq items={copy.faq} />
			<AdFinalCta line={copy.cta} />
		</main>
	);
}
