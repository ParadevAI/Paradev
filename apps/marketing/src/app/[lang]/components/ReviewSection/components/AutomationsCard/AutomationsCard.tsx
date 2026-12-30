import { Trans } from "@lingui/react/macro";
import { Clock } from "lucide-react";
import { FaSlack } from "react-icons/fa";
import { SiLinear, SiSentry } from "react-icons/si";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const RULES = [
	{
		trigger: "New error in Sentry",
		action: "Find the cause and fix it",
		icon: SiSentry,
		on: true,
	},
	{
		trigger: "Message in #bugs",
		action: "Reproduce it and reply",
		icon: FaSlack,
		on: true,
	},
	{
		trigger: "Issue assigned",
		action: "Start the work",
		icon: SiLinear,
		on: true,
	},
	{
		trigger: "Every Monday at 9:00",
		action: "Update old packages",
		icon: Clock,
		on: false,
	},
];

export function AutomationsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Automations</Trans>}
			description={
				<Trans>
					Start agents from an alert, an issue, a message or a schedule.
				</Trans>
			}
		>
			<Panel className="mx-5 my-auto divide-y divide-ink sm:mx-[1.625rem]">
				{RULES.map((rule, index) => (
					<div
						key={rule.trigger}
						className="flex h-[4.125rem] items-center gap-3.5 px-4"
					>
						<rule.icon className="size-[1.125rem] shrink-0" />
						<div className="min-w-0 flex-1">
							<p className="truncate font-medium">{rule.trigger}</p>
							<p className="truncate text-xs text-muted-foreground">
								{rule.action}
							</p>
						</div>
						<span
							style={playStep(1 + index * 2)}
							className={`relative flex h-5 w-9 rounded-full border border-ink p-[3px] ${rule.on ? "justify-end" : ""}`}
						>
							{rule.on && (
								<i className="play-fade absolute inset-0 bg-ink [border-radius:inherit]" />
							)}
							<i
								className={`relative size-3 rounded-full ${rule.on ? "play-switch bg-white" : "bg-ink"}`}
							/>
						</span>
					</div>
				))}
			</Panel>
		</FeatureCard>
	);
}
