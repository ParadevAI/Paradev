import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import type { Breadcrumb } from "./utils/buildBreadcrumbs";

function serializeJsonLd(schema: unknown): string {
	return JSON.stringify(schema).replace(
		/[<>&]/g,
		(character) =>
			`\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
	);
}

interface DocsJsonLdProps {
	title: string;
	description?: string;
	url: string;
	image: string;
	dateModified?: Date;
	breadcrumbs: Breadcrumb[];
}

export function DocsJsonLd({
	title,
	description,
	url,
	image,
	dateModified,
	breadcrumbs,
}: DocsJsonLdProps) {
	const schema = {
		"@context": "https://schema.org",
		"@graph": [
			{
				"@type": "TechArticle",
				"@id": `${url}#article`,
				headline: title,
				...(description && { description }),
				...(dateModified && { dateModified: dateModified.toISOString() }),
				url,
				mainEntityOfPage: { "@type": "WebPage", "@id": url },
				image,
				inLanguage: "en",
				isPartOf: {
					"@type": "WebSite",
					name: `${BRAND.NAME} Docs`,
					url: COMPANY.DOCS_URL,
				},
				publisher: {
					"@type": "Organization",
					"@id": `${COMPANY.MARKETING_URL}/#organization`,
					name: BRAND.NAME,
					url: COMPANY.MARKETING_URL,
					logo: {
						"@type": "ImageObject",
						url: `${COMPANY.MARKETING_URL}/logo.png`,
					},
				},
			},
			...(breadcrumbs.length > 1
				? [
						{
							"@type": "BreadcrumbList",
							itemListElement: breadcrumbs.map((crumb, index) => ({
								"@type": "ListItem",
								position: index + 1,
								name: crumb.name,
								item: crumb.url,
							})),
						},
					]
				: []),
		],
	};

	return <script type="application/ld+json">{serializeJsonLd(schema)}</script>;
}
