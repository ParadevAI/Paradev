import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { AgentLogo } from "../AgentLogo";
import { AmbientField } from "../AmbientField";
import { PlayOnView, playStep } from "../PlayOnView";
import { SectionIntro } from "../SectionIntro";
import { LinearCard } from "./components/LinearCard";
import { SlackCard } from "./components/SlackCard";
import { TerminalCard } from "./components/TerminalCard";
import { SUPPORTED_AGENTS } from "./constants";

export function AgentsSection() {
	return (
		<section className="relative overflow-x-clip pt-24 sm:pt-[9.375rem]">
			<Image
				src="/vision/factory/dots-agents.webp"
				alt=""
				width={2880}
				height={1040}
				unoptimized
				className="pointer-events-none absolute top-5 left-1/2 hidden h-auto w-full min-w-[90rem] max-w-none -translate-x-1/2 motion-reduce:md:block"
			/>
			<AmbientField
				variant="dots-agents"
				className="absolute inset-x-0 top-5 hidden h-[32.5rem] motion-safe:md:block"
			/>
			<div className="relative mx-auto max-w-7xl px-5 sm:px-8">
				<SectionIntro
					centered
					eyebrow={<Trans>Agents and models</Trans>}
					title={<Trans>Bring the agents you already use</Trans>}
				>
					<Trans>
						Pick one for every thread, or let your Dev choose. Use the plans and
						keys you already pay for.
					</Trans>
				</SectionIntro>
				<PlayOnView
					as="ul"
					className="mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-border bg-border sm:grid-cols-4 lg:grid-cols-7"
				>
					{SUPPORTED_AGENTS.map((agent, index) => (
						<li
							key={agent.id}
							style={playStep(index * 0.5)}
							className="group flex h-28 flex-col sm:max-lg:last:col-span-3 justify-between bg-background p-5 text-sm lg:h-[8.25rem]"
						>
							<span className="play-pop w-fit">
								<span className="block transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:scale-110">
									<AgentLogo agent={agent.id} size={24} />
								</span>
							</span>
							{agent.name}
						</li>
					))}
				</PlayOnView>
				<div className="mt-3 grid gap-3 lg:grid-cols-3">
					<SlackCard className="lg:h-[22.5rem]" />
					<LinearCard className="lg:h-[22.5rem]" />
					<TerminalCard className="h-[22.5rem]" />
				</div>
			</div>
		</section>
	);
}
