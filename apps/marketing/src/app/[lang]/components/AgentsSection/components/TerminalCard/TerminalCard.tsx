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
			backdrop="ember"
			className={className}
			title={<Trans>Your terminal</Trans>}
			description={
				<Trans>Drive the app and the cloud from the CLI, the SDK or MCP.</Trans>
			}
		>
			<div className="mt-9 ml-5 flex-1 overflow-hidden rounded-tl-xl bg-[#120c09]/88 px-5 py-[1.125rem] font-mono text-[0.8125rem] leading-[1.5625rem] tracking-[-0.01em] whitespace-pre sm:ml-6">
				{SESSION.map((line, index) => (
					<div
						key={line.text}
						style={playStep(1 + index * 2)}
						className={`play-step ${line.prompt ? "" : "text-[#a8a298]"}`}
					>
						{line.prompt && <span className="text-[#ff9a5c]">$ </span>}
						{line.text}
					</div>
				))}
			</div>
		</FeatureCard>
	);
}
