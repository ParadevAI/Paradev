import { Trans } from "@lingui/react/macro";
import { BODY_TYPE, PAGE_MARGIN } from "../../constants";

const AGENTS = [
	"Claude Code",
	"Codex",
	"OpenCode",
	"Cursor Agent",
	"Copilot",
	"Gemini CLI",
	"Grok",
	"Devin",
	"Amp",
	"Droid",
	"Kimi Code",
	"Mistral Vibe",
	"Antigravity",
	"Kiro",
	"Pi",
	"Oh My Pi",
	"Mastracode",
	"Hermes",
	"Muse Code",
	"fx",
	"UFO",
];

export function AgentList() {
	return (
		<section
			className={`pt-32 lg:grid lg:grid-cols-12 lg:gap-x-6 lg:pt-72 ${PAGE_MARGIN}`}
		>
			<div className={`lg:col-span-4 ${BODY_TYPE}`}>
				<h2 className="font-semibold text-foreground">
					<Trans>Works with any agent</Trans>
				</h2>
				<p className="mt-1 max-w-[22rem] text-pretty text-muted-foreground">
					<Trans>
						Use the agent plans and API keys you already have. Your provider
						bills you directly.
					</Trans>
				</p>
			</div>
			<ul className="mt-8 text-balance text-[1.75rem] leading-[1.35] tracking-tight text-foreground lg:col-span-8 lg:-mt-2.5 lg:text-[2.75rem] lg:leading-[1.25]">
				{AGENTS.map((agent) => (
					<li
						key={agent}
						className="inline after:content-[',_'] last:after:content-none"
					>
						<span className="whitespace-nowrap">{agent}</span>
					</li>
				))}
			</ul>
		</section>
	);
}
