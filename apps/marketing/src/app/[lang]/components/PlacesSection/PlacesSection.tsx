import { Trans, useLingui } from "@lingui/react/macro";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { SectionIntro } from "@/app/[lang]/components/SectionIntro";
import { StoreLinks } from "./components/StoreLinks";
import { PLACES } from "./constants";

export function PlacesSection() {
	const { t } = useLingui();

	return (
		<section className="pt-4 sm:pt-8">
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				<SectionIntro
					title={
						<Trans>
							Run agents on your computer, your server, or Paradev Cloud.
						</Trans>
					}
				>
					<Trans>Workspaces on all three show up in the same sidebar.</Trans>
				</SectionIntro>
				<dl className="mt-10 border-border border-t sm:mt-12">
					{PLACES.map(({ id, name, description, plan }) => (
						<div
							key={id}
							className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-2 border-border border-b py-5 lg:gap-x-12 lg:grid-cols-[minmax(0,1fr)_7.5rem_25rem] xl:grid-cols-[25rem_minmax(0,1fr)_25rem] xl:gap-x-20"
						>
							<dt className="font-light text-2xl text-foreground tracking-[-0.025em] sm:text-3xl">
								{t(name)}
							</dt>
							<dd className="font-mono text-muted-foreground text-xs">
								{t(plan)}
							</dd>
							<dd className="max-w-[34rem] text-pretty text-base text-muted-foreground leading-relaxed max-lg:col-span-full">
								{t(description)}
								{id === "phone" && <StoreLinks />}
							</dd>
						</div>
					))}
				</dl>
				<LocaleLink
					href="/pricing"
					className="mt-6 inline-block text-foreground text-sm underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
				>
					<Trans>See pricing</Trans>
				</LocaleLink>
			</div>
		</section>
	);
}
