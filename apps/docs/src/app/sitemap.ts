import { COMPANY } from "@superset/shared/constants";
import type { MetadataRoute } from "next";
import { source } from "@/lib/source";

export default function sitemap(): MetadataRoute.Sitemap {
	const baseUrl = COMPANY.DOCS_URL;

	return source.getPages().map((page) => ({
		url: `${baseUrl}${page.url}`,
		...(page.data.lastModified && { lastModified: page.data.lastModified }),
		changeFrequency: "weekly" as const,
		priority: page.url === "/" || page.url === "/overview" ? 1.0 : 0.8,
	}));
}
