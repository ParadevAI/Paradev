import { TESTIMONIALS } from "@/app/[lang]/components/WallOfLoveSection/constants";
import { FAQPageJsonLd } from "@/components/JsonLd";
import type { CompetitorLandingCopy } from "../../competitor-copy";
import { LandingHero } from "../LandingHero";
import { Comparison } from "./components/Comparison";
import { Faq } from "./components/Faq";
import { FinalCta } from "./components/FinalCta";
import { ProofPoints } from "./components/ProofPoints";
import { ProofStrip } from "./components/ProofStrip";

export function CompetitorLanding({ copy }: { copy: CompetitorLandingCopy }) {
	const testimonials = copy.testimonialIds.map((id) => {
		const testimonial = TESTIMONIALS.find((item) => item.id === id);
		if (!testimonial) throw new Error(`Unknown testimonial id: ${id}`);
		return testimonial;
	});

	return (
		<main className="flex flex-col bg-background">
			<FAQPageJsonLd items={copy.faq} />
			<LandingHero
				lead={copy.lead}
				emphasis={copy.emphasis}
				subheadline={copy.subheadline}
			/>
			<Comparison comparison={copy.comparison} />
			<ProofPoints points={copy.proofPoints} />
			<ProofStrip testimonials={testimonials} />
			<Faq items={copy.faq} />
			<FinalCta line={copy.cta} />
		</main>
	);
}
