import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { ArrowRight } from "lucide-react";
import { FAQ_ITEMS } from "../../../FAQSection/constants";
import { LocaleLink } from "../../../LocaleLink";
import { Window } from "../Window";
import { TrustFacts } from "./components/TrustFacts";

export function FaqWindow() {
	const { t } = useLingui();

	return (
		<Window
			id="faq"
			heading={<Trans>Questions</Trans>}
			lead={
				<Trans>
					Ask anything else on{" "}
					<a
						href={COMPANY.DISCORD_URL}
						target="_blank"
						rel="noopener noreferrer"
						className="text-foreground underline decoration-(color:--tty-line) underline-offset-4 transition-colors hover:decoration-foreground"
					>
						Discord
					</a>
					.
				</Trans>
			}
		>
			<div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
				<div className="border-(color:--tty-line) border-t">
					{FAQ_ITEMS.map((item) => (
						<details
							key={item.id}
							name="home-faq"
							className="group border-(color:--tty-line) border-b last:border-b-0"
						>
							<summary className="flex cursor-pointer list-none gap-3 px-4 py-3 text-foreground text-sm leading-6 hover:bg-foreground/[0.05] focus-visible:outline-2 focus-visible:outline-brand focus-visible:-outline-offset-2 sm:px-6 [&::-webkit-details-marker]:hidden">
								<span
									aria-hidden="true"
									className="select-none text-brand-light group-open:rotate-90"
								>
									›
								</span>
								{t(item.question)}
							</summary>
							<div className="space-y-2 px-4 pb-5 pl-[calc(1rem+1ch+0.75rem)] text-[0.8125rem] text-muted-foreground leading-6 sm:px-6 sm:pl-[calc(1.5rem+1ch+0.75rem)]">
								<p className="max-w-[72ch] text-pretty">{t(item.answer)}</p>
								{item.link && (
									<LocaleLink
										href={item.link.href}
										className="inline-flex items-center gap-1.5 text-foreground underline decoration-(color:--tty-line) underline-offset-4 transition-colors hover:decoration-foreground"
									>
										{t(item.link.label)}
										<ArrowRight aria-hidden="true" className="size-3" />
									</LocaleLink>
								)}
							</div>
						</details>
					))}
				</div>
				<TrustFacts />
			</div>
		</Window>
	);
}
