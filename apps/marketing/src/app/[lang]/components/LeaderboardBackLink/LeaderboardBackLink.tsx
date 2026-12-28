import { Trans } from "@lingui/react/macro";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
export function LeaderboardBackLink() {
	return (
		<LocaleLink
			href="/leaderboard"
			className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground hover:underline underline-offset-4"
		>
			<Trans>← Back to leaderboard</Trans>
		</LocaleLink>
	);
}
