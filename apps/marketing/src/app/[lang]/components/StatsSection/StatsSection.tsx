import { Trans } from "@lingui/react/macro";
import { formatStarCount } from "@superset/shared/github-stars";
import type { ReactNode } from "react";
import { getGitHubStars } from "../../utils/getGitHubStars";
import { SUPPORTED_AGENTS } from "../AgentsSection";

export async function StatsSection() {
	const stars = await getGitHubStars();
	const stats: { id: string; value: string; label: ReactNode }[] = [
		{
			id: "agents",
			value: String(SUPPORTED_AGENTS.length),
			label: <Trans>Coding agents supported</Trans>,
		},
		{
			id: "license",
			value: "MIT",
			label: <Trans>Licensed, from the first commit</Trans>,
		},
		{ id: "soc2", value: "SOC 2", label: <Trans>Type II compliant</Trans> },
	];
	if (stars !== null) {
		stats.unshift({
			id: "stars",
			value: formatStarCount(stars),
			label: <Trans>Stars on GitHub</Trans>,
		});
	}

	return (
		<section className="mx-auto w-full max-w-7xl px-5 sm:px-8">
			<dl className="grid grid-cols-2 gap-x-6 gap-y-8 border-t border-border pt-11 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
				{stats.map((stat) => (
					<div key={stat.id} className="flex flex-col-reverse justify-end">
						<dt className="mt-1.5 text-sm text-muted-foreground">
							{stat.label}
						</dt>
						<dd className="text-[2.625rem] leading-[1.1] tracking-[-0.045em]">
							{stat.value}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
