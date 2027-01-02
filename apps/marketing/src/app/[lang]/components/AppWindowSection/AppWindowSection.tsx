import { Trans } from "@lingui/react/macro";
import { SectionIntro } from "@/app/[lang]/components/SectionIntro";
import { TaskWindow } from "./components/TaskWindow";

interface AppWindowSectionProps {
	sunset?: boolean;
}

export function AppWindowSection({ sunset }: AppWindowSectionProps) {
	return (
		<section
			id="features"
			className={`scroll-mt-24 ${sunset ? "relative -mt-5 sm:-mt-10" : "pt-20 sm:pt-28"}`}
		>
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				{!sunset && (
					<SectionIntro
						title={
							<Trans>All your agents and their changes in one window.</Trans>
						}
					>
						<Trans>
							Open a workspace to read the agent's chat or terminal. Its diff is
							in the same window, with buttons to commit, push, or create a pull
							request.
						</Trans>
					</SectionIntro>
				)}
				<div className={sunset ? "" : "mt-10 sm:mt-12"}>
					<TaskWindow />
				</div>
			</div>
		</section>
	);
}
