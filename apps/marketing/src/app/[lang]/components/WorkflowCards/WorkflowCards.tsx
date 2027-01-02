import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import Image from "next/image";
import { LuArrowUpRight } from "react-icons/lu";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { SectionIntro } from "@/app/[lang]/components/SectionIntro";

const CARDS = [
	{
		id: "cloud",
		image: "cloud-workspaces",
		title: msg({ message: "Cloud workspaces" }),
		description: msg({
			message:
				"Each workspace runs on its own cloud machine, so agents keep working after you close your laptop. Supports Claude Code, Codex, and Antigravity.",
		}),
	},
	{
		id: "automations",
		image: "automations",
		title: msg({ message: "Automations" }),
		description: msg({
			message:
				"An automation starts an agent when something happens in GitHub, Slack, Linear, or Sentry, or at a time you set. Each run gets a workspace that you can open and continue.",
		}),
	},
	{
		id: "mobile",
		image: "mobile-desktop",
		title: msg({ message: "Mobile app" }),
		description: msg({
			message:
				"Start agents, answer their questions, review diffs, and merge pull requests. Runs on iPhone, iPad, and Android.",
		}),
	},
];

export function WorkflowCards() {
	const { t } = useLingui();

	return (
		<section className="pt-4 sm:pt-8">
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				<SectionIntro title={<Trans>Start work from anywhere</Trans>}>
					<Trans>
						Workspaces on your own computer are free. These three need a paid
						plan.
					</Trans>
				</SectionIntro>
				<div className="mt-10 grid gap-10 sm:mt-12 sm:gap-8 lg:grid-cols-3 lg:gap-6">
					{CARDS.map(({ id, image, title, description }) => (
						<LocaleLink
							key={id}
							href={`/${id}`}
							className="group grid content-start gap-x-8 gap-y-5 rounded-lg focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-4 sm:max-lg:grid-cols-[2fr_3fr] sm:max-lg:items-center"
						>
							<Image
								src={`/images/readme/${image}.png`}
								width={1200}
								height={750}
								sizes="(min-width: 1280px) 390px, (min-width: 1024px) 32vw, (min-width: 640px) 37vw, 100vw"
								alt=""
								className="aspect-[8/5] w-full rounded-lg border border-border object-cover"
							/>
							<div>
								<h3 className="flex items-center justify-between gap-3 font-light text-2xl text-foreground tracking-[-0.025em]">
									{t(title)}
									<LuArrowUpRight
										aria-hidden="true"
										className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
									/>
								</h3>
								<p className="mt-2 text-pretty text-base text-muted-foreground leading-relaxed">
									{t(description)}
								</p>
							</div>
						</LocaleLink>
					))}
				</div>
			</div>
		</section>
	);
}
