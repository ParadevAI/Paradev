import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import type { ReactNode } from "react";

const FACTS: { id: string; title: ReactNode; body: ReactNode }[] = [
	{
		id: "open-source",
		title: <Trans>Open Source</Trans>,
		body: (
			<Trans>
				Paradev is MIT licensed, so you're never locked in. Read or change the
				code on GitHub.
			</Trans>
		),
	},
	{
		id: "local-first",
		title: <Trans>Local First</Trans>,
		body: (
			<Trans>
				Local workspace files live on your machine. Agents send prompts and
				context to the model providers you configure.
			</Trans>
		),
	},
	{
		id: "your-accounts",
		title: <Trans>Bring Your Own Subscription</Trans>,
		body: (
			<Trans>
				Use the agent plans and API keys you already have. Your provider bills
				you directly.
			</Trans>
		),
	},
	{
		id: "soc2",
		title: "SOC 2 Type II",
		body: (
			<a
				href={COMPANY.TRUST_URL}
				target="_blank"
				rel="noopener noreferrer"
				className="underline decoration-(color:--tty-line) underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground"
			>
				<Trans>SOC 2 Type II compliant. Request our report.</Trans>
			</a>
		),
	},
];

export function TrustFacts() {
	return (
		<dl
			id="security"
			className="relative scroll-mt-16 border-(color:--tty-line) border-t px-4 sm:px-6 lg:border-l"
		>
			{FACTS.map((fact) => (
				<div
					key={fact.id}
					className="border-(color:--tty-line) border-b py-5 last:border-b-0"
				>
					<dt className="text-foreground text-sm">{fact.title}</dt>
					<dd className="mt-1.5 text-pretty text-[0.8125rem] text-muted-foreground leading-5">
						{fact.body}
					</dd>
				</div>
			))}
		</dl>
	);
}
