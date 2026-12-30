import { Trans } from "@lingui/react/macro";
import { FaGithub, FaSlack } from "react-icons/fa";
import {
	SiLinear,
	SiNotion,
	SiPosthog,
	SiSentry,
	SiStripe,
	SiVercel,
} from "react-icons/si";
import { FeatureCard } from "../../../FeatureCard";
import { playStep } from "../../../PlayOnView";

const TOOLS = [
	{ name: "GitHub", icon: FaGithub },
	{ name: "Sentry", icon: SiSentry },
	{ name: "Notion", icon: SiNotion },
	{ name: "Stripe", icon: SiStripe },
	{ name: "Slack", icon: FaSlack },
	{ name: "Linear", icon: SiLinear },
	{ name: "Vercel", icon: SiVercel },
	{ name: "PostHog", icon: SiPosthog },
];

export function ToolsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>All your tools</Trans>}
			description={
				<Trans>GitHub, Sentry, Notion, Stripe and more than 40 others.</Trans>
			}
		>
			<div className="mx-auto my-auto grid w-full max-w-[29rem] grid-cols-4 gap-3 px-5 sm:gap-3.5">
				{TOOLS.map((tool, index) => (
					<span
						key={tool.name}
						style={playStep(index * 0.7)}
						className="play-step grid h-[5.5rem] place-items-center border border-ink bg-card"
					>
						<tool.icon className="size-7 sm:size-8" />
					</span>
				))}
			</div>
		</FeatureCard>
	);
}
