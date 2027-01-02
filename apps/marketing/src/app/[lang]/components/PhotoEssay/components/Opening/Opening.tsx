import { Trans, useLingui } from "@lingui/react/macro";
import { DEFAULT_LOCALE } from "@superset/i18n/locales";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { BODY_TYPE, PAGE_MARGIN } from "../../constants";
import { PIXEL_TYPE, PIXEL_TYPE_LOCALES } from "../../utils/geistPixel";
import { OpeningActions } from "./components/OpeningActions";
import { SidebarPhoto } from "./components/SidebarPhoto";

const PIXEL_HEADLINE = `${PIXEL_TYPE} -ml-(--pixel) [--pixel:1.5px] min-[23.4375rem]:[--pixel:1.75px] min-[25.75rem]:[--pixel:2px] md:[--pixel:3px] lg:[--pixel:2.5px]`;
const SHORT_HEADLINE =
	"min-[72rem]:[--pixel:3px] xl:[@media(min-height:51rem)]:[--pixel:4px] min-[112rem]:[@media(min-height:51rem)]:[--pixel:5px]";
const LONG_HEADLINE =
	"xl:[--pixel:3px] min-[112rem]:[@media(min-height:51rem)]:[--pixel:4px]";
const SANS_HEADLINE =
	"break-keep text-[2.75rem] font-medium leading-[1.1] tracking-tight lg:text-6xl xl:[@media(min-height:51rem)]:text-7xl";

export function Opening() {
	const { t, i18n } = useLingui();
	const headlineType = PIXEL_TYPE_LOCALES.has(i18n.locale)
		? `${PIXEL_HEADLINE} ${i18n.locale === DEFAULT_LOCALE ? SHORT_HEADLINE : LONG_HEADLINE}`
		: SANS_HEADLINE;

	return (
		<section className="lg:flex lg:min-h-[max(calc(100svh-4rem),38rem)] lg:flex-row-reverse">
			<SidebarPhoto
				alt={t({
					message:
						"The Paradev task list with ten tasks in two projects, acme-web and acme-api. Each task has a mark that shows its status.",
				})}
			/>
			<div
				className={`flex min-w-0 flex-1 flex-col pt-6 lg:justify-between lg:gap-10 lg:pr-10 lg:pb-24 ${PAGE_MARGIN}`}
			>
				<LocaleLink
					href="/blog/superset-is-now-paradev"
					className="self-start text-[0.8125rem] text-balance text-muted-foreground sm:text-sm underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground"
				>
					<Trans>Superset is now Paradev. Also, we raised an $11.5M seed</Trans>
				</LocaleLink>
				<div className="mt-7 lg:mt-0">
					<h1 className={`text-foreground wrap-break-word ${headlineType}`}>
						<Trans>Ten coding agents at&nbsp;work</Trans>
					</h1>
					<p
						id="hero-subheadline"
						className={`mt-5 max-w-[31rem] text-pretty text-muted-foreground lg:mt-7 ${BODY_TYPE}`}
					>
						<Trans>
							Paradev runs Claude Code, Codex, and any other CLI agent side by
							side, on your computer or in the cloud.
						</Trans>
					</p>
					<OpeningActions />
				</div>
				<p className="mt-10 max-w-[25rem] text-sm leading-relaxed text-pretty text-muted-foreground lg:mt-0">
					<Trans>
						Ten demo tasks in two projects. Seven agents are working, two have
						finished, and one needs an answer.
					</Trans>
				</p>
			</div>
		</section>
	);
}
