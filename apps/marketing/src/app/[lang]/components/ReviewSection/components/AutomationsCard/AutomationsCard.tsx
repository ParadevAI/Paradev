import { Trans } from "@lingui/react/macro";
import {
	CircleDot,
	Clock,
	Hash,
	type LucideIcon,
	TriangleAlert,
} from "lucide-react";
import { FeatureCard } from "../../../FeatureCard";
import { IconTile, type TileTone } from "../../../IconTile";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const RULES: {
	trigger: string;
	action: string;
	icon: LucideIcon;
	tone: TileTone;
	on: boolean;
}[] = [
	{
		trigger: "New error in Sentry",
		action: "Find the cause and fix it",
		icon: TriangleAlert,
		tone: "ember",
		on: true,
	},
	{
		trigger: "Message in #bugs",
		action: "Reproduce it and reply",
		icon: Hash,
		tone: "sky",
		on: true,
	},
	{
		trigger: "Issue assigned",
		action: "Start the work",
		icon: CircleDot,
		tone: "leaf",
		on: true,
	},
	{
		trigger: "Mondays at 9:00",
		action: "Update old packages",
		icon: Clock,
		tone: "stone",
		on: false,
	},
];

export function AutomationsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Automations</Trans>}
			description={
				<Trans>Start work from an alert, an issue or a schedule.</Trans>
			}
		>
			<Panel className="mx-5 my-auto divide-y divide-border px-[1.125rem] py-1 sm:mx-6">
				{RULES.map((rule, index) => (
					<div
						key={rule.trigger}
						style={playStep(1 + index * 2)}
						className="play-step flex items-center gap-3 py-[11px]"
					>
						<IconTile tone={rule.tone}>
							<rule.icon strokeWidth={1.5} className="size-[0.9375rem]" />
						</IconTile>
						<div className="min-w-0 flex-1">
							<p className="truncate">{rule.trigger}</p>
							<p className="truncate text-[0.8125rem] text-muted-foreground">
								{rule.action}
							</p>
						</div>
						<span
							className={`relative flex h-[19px] w-8 rounded-full bg-[#dad7ce] p-0.5 ${rule.on ? "justify-end" : ""}`}
						>
							{rule.on && (
								<i className="play-fade absolute inset-0 rounded-full bg-ember" />
							)}
							<i
								className={`relative size-[15px] rounded-full bg-white ${rule.on ? "play-switch" : ""}`}
							/>
						</span>
					</div>
				))}
			</Panel>
		</FeatureCard>
	);
}
