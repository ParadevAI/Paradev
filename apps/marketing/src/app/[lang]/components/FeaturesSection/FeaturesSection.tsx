import { Trans, useLingui } from "@lingui/react/macro";
import Image from "next/image";
import { LuArrowUpRight } from "react-icons/lu";
import { LocaleLink } from "../LocaleLink";
import { WORKFLOWS } from "./workflows";

export function FeaturesSection() {
	const { t } = useLingui();

	return (
		<section
			id="features"
			className="mx-auto w-full max-w-[1224px] scroll-mt-20 px-5 sm:px-8"
		>
			<h2 className="mb-8 text-3xl font-medium tracking-tight sm:text-4xl lg:text-5xl">
				<Trans>Start work from anywhere</Trans>
			</h2>
			<div className="grid gap-10 md:grid-cols-3 md:gap-5">
				{WORKFLOWS.map(({ id, title, description, screenshot }) => (
					<LocaleLink
						key={id}
						id={id}
						href={`/${id}`}
						className="group scroll-mt-24 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-light"
					>
						<Image
							src={`/images/readme/${screenshot}.png`}
							width={1200}
							height={750}
							sizes="(min-width: 1224px) 374px, (min-width: 768px) 32vw, 100vw"
							alt=""
							className="aspect-[8/5] w-full rounded-lg border border-border object-cover transition-colors group-hover:border-brand-light"
						/>
						<h3 className="mt-5 flex items-center justify-between gap-3 text-xl font-medium tracking-tight">
							{t(title)}
							<LuArrowUpRight
								aria-hidden
								className="size-5 shrink-0 text-brand-light transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
							/>
						</h3>
						<p className="mt-2 text-base leading-relaxed text-muted-foreground">
							{t(description)}
						</p>
					</LocaleLink>
				))}
			</div>
		</section>
	);
}
