import { Trans } from "@lingui/react/macro";
import { FeatureCard } from "../../../FeatureCard";
import { playStep } from "../../../PlayOnView";

const SESSION = [
	{ prompt: true, text: "paradev ws create --name fix-login" },
	{ text: "● workspace ready · fix-login" },
	{ prompt: true, text: "paradev ws list" },
	{ text: "● fix-login        claude   working" },
	{ text: "● billing-webhooks codex    review" },
];

export function TerminalCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="ink"
			title={<Trans>Your terminal</Trans>}
			description={
				<Trans>Drive the app and the cloud from the CLI, the SDK or MCP.</Trans>
			}
		>
			<div className="flex flex-1 flex-col justify-center overflow-hidden px-5 font-mono text-[0.8125rem] leading-8 whitespace-pre sm:px-9 sm:text-sm">
				{SESSION.map((line, index) => (
					<p
						key={line.text}
						style={playStep(1 + index * 2)}
						className={`play-step ${line.prompt ? "" : "text-white/60"}`}
					>
						{line.prompt && <span className="text-ember">$ </span>}
						{line.text}
					</p>
				))}
				<i className="mt-2 h-4 w-2 bg-white motion-safe:animate-blink" />
			</div>
		</FeatureCard>
	);
}
