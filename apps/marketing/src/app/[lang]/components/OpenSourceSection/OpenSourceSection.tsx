import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { PlayOnView, playStep } from "../PlayOnView";

export function OpenSourceSection() {
	const facts = [
		{
			id: "open-source",
			title: <Trans>Open Source</Trans>,
			text: (
				<Trans>
					Paradev is MIT licensed, so you're never locked in. Read or change the
					code on GitHub.
				</Trans>
			),
			href: COMPANY.GITHUB_URL,
		},
		{
			id: "local-first",
			title: <Trans>Local First</Trans>,
			text: (
				<Trans>
					In local workspaces, your code and agent sessions stay on your
					machine. Cloud workspaces run in a sandbox.
				</Trans>
			),
		},
		{
			id: "soc2",
			title: "SOC 2 Type II",
			text: <Trans>SOC 2 Type II compliant. Request our report.</Trans>,
			href: COMPANY.TRUST_URL,
		},
	];

	return (
		<section
			id="security"
			className="scroll-mt-16 bg-background pt-20 lg:pt-24"
		>
			<PlayOnView className="line-shell">
				<h2 className="play-step line-heading mb-12 lg:mb-[4.5rem]">
					<Trans>
						Open source, from
						<br />
						the first commit.
					</Trans>
				</h2>
				<ul className="grid gap-9 md:grid-cols-3 md:gap-6">
					{facts.map((fact, index) => (
						<li
							key={fact.id}
							style={playStep(1 + index)}
							className="play-step group relative"
						>
							<h3 className="text-xl font-medium tracking-[-0.03em]">
								{fact.href ? (
									<a
										href={fact.href}
										target="_blank"
										rel="noopener noreferrer"
										className="underline-offset-4 after:absolute after:inset-0 group-hover:underline focus-visible:outline-2 focus-visible:outline-ring"
									>
										{fact.title}
									</a>
								) : (
									fact.title
								)}
							</h3>
							<p className="mt-2.5 max-w-[19rem] text-pretty text-[0.9375rem] leading-[1.42] text-muted-foreground">
								{fact.text}
							</p>
						</li>
					))}
				</ul>
			</PlayOnView>
		</section>
	);
}
