import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowUpRight } from "lucide-react";
import { TESTIMONIALS } from "../../../WallOfLoveSection/constants";
import { Pane } from "../Pane";
import { Window } from "../Window";
import { WindowLink } from "../WindowLink";

const QUOTE_IDS = [
	"AIC_Hugo",
	"ericclemmons",
	"t_blom",
	"TimSuchanek",
	"charlielamb",
];

const QUOTES = QUOTE_IDS.flatMap((id) =>
	TESTIMONIALS.filter((testimonial) => testimonial.id === id),
);

export function PeopleWindow() {
	const { t } = useLingui();

	return (
		<Window
			id="people"
			heading={<Trans>What people say about it.</Trans>}
			lead={<Trans>Posts on X. Some use our old name, Superset.</Trans>}
			meta={
				<WindowLink href="/reviews">
					<Trans>All reviews</Trans>
				</WindowLink>
			}
		>
			<ul className="grid sm:grid-cols-2 lg:grid-cols-3">
				{QUOTES.map((quote) => (
					<li
						key={quote.id}
						className="group flex border-(color:--tty-line) max-sm:last:hidden sm:first:col-span-2 sm:max-lg:odd:not-first:border-l lg:not-first:border-l lg:first:col-span-1 lg:first:row-span-2"
					>
						<Pane
							title={
								<a
									href={quote.url}
									target="_blank"
									rel="noopener noreferrer"
									className="flex items-center gap-1 outline-none transition-colors hover:text-brand-light focus-visible:text-brand-light"
								>
									{quote.handle}
									<ArrowUpRight aria-hidden="true" className="size-3" />
								</a>
							}
							className="flex flex-1 flex-col justify-between gap-4 px-4 pt-7 pb-6 sm:px-6 lg:gap-6 lg:pb-8"
						>
							<blockquote className="whitespace-pre-line text-pretty text-foreground text-sm leading-6 lg:text-[0.9375rem] lg:group-first:text-lg lg:group-first:leading-7">
								{quote.content}
							</blockquote>
							<p className="text-muted-foreground text-xs leading-5">
								<span className="text-foreground">{quote.author}</span>
								{quote.role && (
									<>
										<br />
										{t(quote.role)}
									</>
								)}
							</p>
						</Pane>
					</li>
				))}
			</ul>
		</Window>
	);
}
