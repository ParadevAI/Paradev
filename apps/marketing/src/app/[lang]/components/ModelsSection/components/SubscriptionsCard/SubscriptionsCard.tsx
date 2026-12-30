import { Trans } from "@lingui/react/macro";
import { type AgentId, AgentLogo } from "../../../AgentLogo";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const ACCOUNTS: { agent: AgentId; name: string; connected?: boolean }[] = [
	{ agent: "claude", name: "Claude", connected: true },
	{ agent: "codex", name: "ChatGPT", connected: true },
	{ agent: "copilot", name: "Copilot", connected: true },
	{ agent: "cursor", name: "Cursor" },
];

export function SubscriptionsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Your subscriptions</Trans>}
			description={
				<Trans>Connect Claude, ChatGPT, Copilot, Cursor and more.</Trans>
			}
		>
			<Panel className="mx-5 my-auto divide-y divide-ink sm:mx-[1.875rem]">
				{ACCOUNTS.map((account, index) => (
					<div
						key={account.name}
						className="flex h-[3.625rem] items-center gap-3.5 px-4 text-[0.9375rem]"
					>
						<AgentLogo mono agent={account.agent} size={24} />
						<span className="flex-1">{account.name}</span>
						{account.connected ? (
							<span
								style={playStep(2 + index * 2)}
								className="play-step text-[0.8125rem] text-muted-foreground"
							>
								<Trans>Connected</Trans>
							</span>
						) : (
							<span className="bg-ink px-3 py-1.5 text-[0.8125rem] text-white">
								<Trans>Connect</Trans>
							</span>
						)}
					</div>
				))}
			</Panel>
		</FeatureCard>
	);
}
