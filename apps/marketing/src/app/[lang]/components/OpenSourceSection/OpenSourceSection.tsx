import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Github, KeyRound, Laptop, Scale, ShieldCheck } from "lucide-react";
import { AmbientField } from "../AmbientField";
import { TrackedLink } from "../TrackedLink";

export function OpenSourceSection() {
	const facts = [
		{
			id: "soc2",
			icon: ShieldCheck,
			title: "SOC 2 Type II",
			text: <Trans>Independently audited</Trans>,
		},
		{
			id: "license",
			icon: Scale,
			title: <Trans>MIT licensed</Trans>,
			text: <Trans>Never locked in</Trans>,
		},
		{
			id: "local",
			icon: Laptop,
			title: <Trans>Local first</Trans>,
			text: <Trans>Sessions stay with you</Trans>,
		},
		{
			id: "keys",
			icon: KeyRound,
			title: <Trans>Your own keys</Trans>,
			text: <Trans>Calls go to your provider</Trans>,
		},
	];

	return (
		<section
			id="security"
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 pt-20 sm:px-8 sm:pt-28"
		>
			<div className="relative isolate grid items-center gap-10 overflow-hidden rounded-[14px] bg-[url(/vision/factory/ink.webp)] bg-cover bg-center px-6 py-10 text-white sm:px-12 lg:grid-cols-[1fr_33.25rem]">
				<AmbientField variant="ink" className="absolute inset-0 -z-10" />
				<div>
					<p className="mb-3.5 text-sm">
						<Trans>Open source</Trans>
					</p>
					<h2 className="display-heading">
						<Trans>
							Yours to read,
							<br />
							change and host
						</Trans>
					</h2>
					<p className="mt-3.5 mb-5 max-w-[23rem] text-[0.9375rem] leading-normal text-white/75">
						<Trans>
							Your code stays on your machine in local workspaces, and in a
							sandbox in the cloud.
						</Trans>
					</p>
					<TrackedLink
						href={COMPANY.GITHUB_URL}
						event="github_clicked"
						properties={{ source: "open_source" }}
						target="_blank"
						rel="noopener noreferrer"
						className="site-button site-button-secondary"
					>
						<Github
							aria-hidden
							strokeWidth={1.5}
							className="size-[0.9375rem]"
						/>
						<Trans>View on GitHub</Trans>
					</TrackedLink>
				</div>
				<ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 sm:gap-y-9">
					{facts.map((fact) => (
						<li key={fact.id} className="flex gap-3.5 text-sm">
							<span className="grid size-9 shrink-0 place-items-center rounded-[9px] bg-white/13">
								<fact.icon
									aria-hidden
									strokeWidth={1.5}
									className="size-[1.125rem]"
								/>
							</span>
							<div>
								<p>{fact.title}</p>
								<p className="text-white/75">{fact.text}</p>
							</div>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}
