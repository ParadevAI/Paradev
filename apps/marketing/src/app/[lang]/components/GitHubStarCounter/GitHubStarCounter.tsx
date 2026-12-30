import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { formatStarCount } from "@superset/shared/github-stars";
import { getGitHubStars } from "../../utils/getGitHubStars";
import { TrackedLink } from "../TrackedLink";

export async function GitHubStarCounter() {
	const { i18n } = useLingui();
	const stars = await getGitHubStars();

	if (stars === null) {
		return null;
	}

	return (
		<TrackedLink
			href={COMPANY.GITHUB_URL}
			event="github_clicked"
			properties={{ source: "header" }}
			target="_blank"
			rel="noopener noreferrer"
			className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors p-1 text-sm"
			aria-label={i18n._({
				...msg({
					message: "{count} GitHub stars",
				}),
				values: { count: stars },
			})}
		>
			<span className="text-foreground">GitHub</span>
			<span className="tabular-nums">{formatStarCount(stars)}</span>
		</TrackedLink>
	);
}
