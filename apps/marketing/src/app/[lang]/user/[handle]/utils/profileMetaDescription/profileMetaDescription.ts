import type { SupportedLocale } from "@superset/i18n";
import { formatNumber } from "@superset/i18n/format";
import { BRAND } from "@superset/shared/brand";
import type { ParticipantProfile } from "@/app/[lang]/utils/fetchLeaderboard";
import {
	formatCount,
	formatTokens,
	formatUsd,
} from "@/app/[lang]/utils/formatUsage";
import { fitMetaDescription } from "@/lib/meta-description";

export function profileMetaDescription(
	profile: Pick<
		ParticipantProfile,
		"name" | "handle" | "rank" | "total" | "allTime" | "models"
	>,
	lang: SupportedLocale,
): string {
	const who = profile.name ?? `@${profile.handle}`;
	const modelCount = profile.models.length;
	const models =
		modelCount === 1
			? " across 1 model"
			: modelCount > 1
				? ` across ${formatCount(modelCount, lang)} models`
				: "";
	return fitMetaDescription([
		`${who} ranks #${profile.rank} of ${formatNumber(profile.total, undefined, lang)} on the ${BRAND.NAME} leaderboard, with ${formatTokens(profile.allTime.tokens, lang)} tokens and ${formatUsd(profile.allTime.usd, lang)} of API-equivalent agent usage${models}.`,
		[
			"See their daily contributions, model mix, and tier.",
			"See their daily contributions and model mix.",
			"See their model mix.",
		],
	]);
}
