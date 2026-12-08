import { BRAND } from "@superset/shared/brand";
import type { ThemeListing } from "@/lib/marketplace";
import { fitMetaDescription } from "@/lib/meta-description";

export function themeMetaDescription(theme: ThemeListing): string {
	const author = theme.author.split(/ \(|;/)[0]?.trim();
	const lead =
		author && author !== BRAND.NAME
			? `${theme.name} is a ${theme.type} theme for ${BRAND.NAME} by ${author}.`
			: `${theme.name} is a ${theme.type} theme for ${BRAND.NAME}.`;
	const sentences = theme.description.includes(BRAND.NAME)
		? []
		: (theme.description.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? []);
	const leadingSentences = sentences.map((_, index) =>
		sentences.slice(0, sentences.length - index).join(" "),
	);
	return fitMetaDescription([
		lead,
		leadingSentences,
		[
			"Preview its interface and terminal colors, then download the theme file to install it.",
			"Preview its interface and terminal colors and download the theme file.",
			"Preview its colors and download the theme file.",
			"Download the theme file.",
		],
	]);
}
