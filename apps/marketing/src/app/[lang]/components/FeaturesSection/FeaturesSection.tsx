import { Trans } from "@lingui/react/macro";
import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import { LocaleLink } from "../LocaleLink";

const links = [
	{
		id: "cloud",
		title: <Trans>Cloud workspaces</Trans>,
		description: <Trans>Agents keep working when your laptop is closed.</Trans>,
	},
	{
		id: "browser",
		title: <Trans>In-app browser</Trans>,
		description: <Trans>Hand the browser to your agent.</Trans>,
	},
	{
		id: "pages",
		title: <Trans>Pages</Trans>,
		description: (
			<Trans>
				Share designs and reports. Let your agent handle the feedback.
			</Trans>
		),
	},
	{
		id: "plugins",
		title: <Trans>Plugins</Trans>,
		description: <Trans>Connect agents to your apps</Trans>,
	},
];

export function FeaturesSection() {
	return (
		<section
			id="features"
			className="scroll-mt-16 border-y border-border bg-white"
		>
			<div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 sm:py-20">
				<h2 className="mb-6 text-3xl font-medium tracking-tight sm:text-4xl">
					<Trans>Explore</Trans>
				</h2>
				<ul className="grid gap-x-16 md:grid-cols-2">
					{links.map(({ id, title, description }) => (
						<li key={id} className="border-t border-border">
							<LocaleLink
								href={`/${id}`}
								className="group flex items-center gap-4 py-6"
							>
								<Image
									src={`/images/jobs/${id}.png`}
									width={46}
									height={46}
									unoptimized
									alt=""
									className="shrink-0"
								/>
								<span>
									<span className="text-lg font-medium tracking-tight group-hover:text-brand-dark">
										{title}
									</span>
									<span className="mt-1 block text-[0.9375rem] text-muted-foreground">
										{description}
									</span>
								</span>
								<ArrowUpRight
									aria-hidden="true"
									className="ml-auto size-5 shrink-0 text-muted-foreground group-hover:text-brand-dark"
								/>
							</LocaleLink>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}
