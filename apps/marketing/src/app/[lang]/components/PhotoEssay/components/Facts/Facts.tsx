import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import type { ReactNode } from "react";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { LINK, PAGE_MARGIN } from "../../constants";

interface Fact {
	id: string;
	term: ReactNode;
	detail: ReactNode;
}

const FACTS: Fact[] = [
	{
		id: "open-source",
		term: <Trans>Open Source</Trans>,
		detail: (
			<Trans>
				Paradev is MIT licensed, so you're never locked in. Read or change the
				code on GitHub.
			</Trans>
		),
	},
	{
		id: "local-first",
		term: <Trans>Local First</Trans>,
		detail: (
			<Trans>
				In local workspaces, your code and agent sessions stay on your machine.
				Cloud workspaces run in a sandbox.
			</Trans>
		),
	},
	{
		id: "soc-2",
		term: "SOC 2",
		detail: (
			<a
				href={COMPANY.TRUST_URL}
				target="_blank"
				rel="noopener noreferrer"
				className={LINK}
			>
				<Trans>SOC 2 Type II compliant. Request our report.</Trans>
			</a>
		),
	},
	{
		id: "pricing",
		term: <Trans>Free for everyone</Trans>,
		detail: (
			<LocaleLink href="/pricing" className={LINK}>
				<Trans>See pricing</Trans>
			</LocaleLink>
		),
	},
];

export function Facts() {
	return (
		<section
			id="security"
			className={`scroll-mt-16 pt-32 lg:pt-72 ${PAGE_MARGIN}`}
		>
			<dl className="grid gap-x-6 gap-y-10 text-[1.0625rem] leading-relaxed md:grid-cols-2 xl:grid-cols-4">
				{FACTS.map((fact) => (
					<div key={fact.id} className="max-w-[22rem]">
						<dt className="font-semibold text-foreground">{fact.term}</dt>
						<dd className="mt-1 text-pretty text-muted-foreground">
							{fact.detail}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
