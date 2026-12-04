import { BRAND } from "@superset/shared/brand";
import type { Metadata } from "next";
import { localeUrl, pageOpenGraph } from "@/app/[lang]/metadata";
import { type LandingCopy, landingCopy } from "./copy";

export function landingMetadata(slug: keyof typeof landingCopy): Metadata {
	return landingCopyMetadata(slug, landingCopy[slug]);
}

export function landingCopyMetadata(slug: string, copy: LandingCopy): Metadata {
	const title = copy.title ?? `${copy.lead} ${copy.emphasis}`;
	const description = copy.description ?? copy.feature?.description;
	const url = localeUrl("en", `/land/${slug}`);
	const image = copy.image
		? { ...copy.image, alt: title }
		: { url: "/og-image.png" };
	return {
		title,
		description,
		alternates: { canonical: url },
		robots: { index: copy.indexable ?? false, follow: true },
		openGraph: pageOpenGraph({
			type: "website",
			locale: "en_US",
			siteName: BRAND.NAME,
			url,
			title,
			description,
			images: [image],
		}),
		twitter: {
			card: "summary_large_image",
			title,
			description,
			images: [image.url],
		},
	};
}
