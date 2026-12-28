import { msg } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { TESTIMONIALS as MOBILE_TESTIMONIALS } from "@/app/[lang]/mobile/components/MobileTestimonials/constants";
import { initServerI18n } from "@/app/i18n-server";
import { ReviewCard } from "./components/ReviewCard";
import { REVIEW_SECTIONS, REVIEWS } from "./constants";

const REVIEWS_BY_ID = new Map(REVIEWS.map((review) => [review.id, review]));

export async function generateMetadata(): Promise<Metadata> {
	const lang = await initServerI18n();
	const i18n = getI18nInstance(lang);
	return {
		title: i18n._(msg({ message: "Paradev reviews" })),
		description: i18n._(
			msg({
				message:
					"What developers say about Paradev (formerly Superset): switching from other tools, daily use, running coding agents in parallel, and the mobile app.",
			}),
		),
		alternates: localizedAlternates(lang, "/reviews"),
	};
}

export default async function ReviewsPage() {
	const lang = await initServerI18n();
	const i18n = getI18nInstance(lang);
	return (
		<main className="mx-auto w-full max-w-6xl px-6 py-12 sm:px-8 sm:py-20">
			<header>
				<h1 className="font-medium text-4xl text-foreground tracking-tight sm:text-5xl">
					<Trans>Paradev reviews</Trans>
				</h1>
				<p className="mt-5 max-w-2xl text-lg text-muted-foreground leading-relaxed">
					<Trans>
						What people say about Paradev, which was called Superset until
						October 2026.
					</Trans>
				</p>
				<p className="mt-3 max-w-2xl text-muted-foreground text-sm leading-relaxed">
					<Trans>
						We chose these quotes. Posts from X link to the original, and “…”
						marks text we left out. Investors in Paradev are labeled.
					</Trans>
				</p>
			</header>

			{REVIEW_SECTIONS.map((section) => (
				<section
					key={section.id}
					id={section.id}
					className="mt-14 scroll-mt-24"
				>
					<h2 className="font-medium text-2xl text-foreground tracking-tight">
						{i18n._(section.title)}
					</h2>
					<div className="mt-6 columns-1 gap-4 md:columns-2 lg:columns-3">
						{section.reviewIds.map((id) => {
							const review = REVIEWS_BY_ID.get(id);
							if (!review) return null;
							if (review.directMessage) {
								return (
									<ReviewCard
										key={id}
										author={review.author}
										role={review.role && i18n._(review.role)}
										quote={review.content}
										directMessage
									/>
								);
							}
							return (
								<ReviewCard
									key={id}
									author={review.author}
									role={review.role ? i18n._(review.role) : review.handle}
									quote={review.content}
									avatar={review.avatar}
									href={review.url}
									investor={review.investor}
									translated={Boolean(review.originalContent)}
								/>
							);
						})}
					</div>
				</section>
			))}

			<section id="mobile" className="mt-14 scroll-mt-24">
				<h2 className="font-medium text-2xl text-foreground tracking-tight">
					<Trans>Using the mobile app</Trans>
				</h2>
				<div className="mt-6 columns-1 gap-4 md:columns-2 lg:columns-3">
					{MOBILE_TESTIMONIALS.map((testimonial) => (
						<ReviewCard
							key={testimonial.name}
							author={testimonial.name}
							role={i18n._(testimonial.role)}
							quote={i18n._(testimonial.quote)}
							avatar={testimonial.avatar}
							href={testimonial.href}
							investor={testimonial.investor}
						/>
					))}
				</div>
			</section>
		</main>
	);
}
