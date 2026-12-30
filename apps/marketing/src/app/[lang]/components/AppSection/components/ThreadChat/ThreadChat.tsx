import { Trans } from "@lingui/react/macro";
import { ArrowUp, Check, GitBranch } from "lucide-react";
import { AgentLogo } from "../../../AgentLogo";
import { IconTile } from "../../../IconTile";
import { MergeChip } from "../../../MergeChip";
import { playStep } from "../../../PlayOnView";

const STEPS = [
	{ name: "Fix the form", agent: "Claude" },
	{ name: "Write a regression test", agent: "Codex" },
	{ name: "Check the other forms", agent: "Claude" },
];

export function ThreadChat() {
	return (
		<div className="flex min-w-0 flex-1 flex-col border-border md:max-w-[27.25rem] md:shrink-0 md:border-r">
			<div className="flex h-[3.125rem] shrink-0 items-center justify-between gap-3 border-b border-border px-5">
				<span className="flex items-center gap-2.5 whitespace-nowrap">
					<AgentLogo agent="claude" />
					Sign-up form
				</span>
				<span className="flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
					<GitBranch strokeWidth={1.5} className="size-[13px] shrink-0" />
					<span className="truncate">keep-signup-inputs</span>
				</span>
			</div>
			<div className="flex flex-1 flex-col gap-4 p-5">
				<p
					style={playStep(2)}
					className="play-step ml-8 rounded-xl bg-muted px-3.5 py-3 sm:ml-14"
				>
					The sign-up form clears every field when the email is taken. Can you
					fix it?
				</p>
				<p style={playStep(5)} className="play-step">
					I split this into three threads so they can run at the same time.
				</p>
				<div
					style={playStep(6)}
					className="play-step divide-y divide-border rounded-xl border border-border px-3.5"
				>
					{STEPS.map((step, index) => (
						<div
							key={step.name}
							style={playStep(8 + index * 3)}
							className="flex h-[2.875rem] items-center gap-2.5"
						>
							<span className="play-pop">
								<IconTile tone="leaf">
									<Check strokeWidth={1.5} className="size-[0.9375rem]" />
								</IconTile>
							</span>
							<span className="flex-1 truncate">{step.name}</span>
							<span className="text-muted-foreground">{step.agent}</span>
						</div>
					))}
				</div>
				<p style={playStep(18)} className="play-step">
					The form now keeps what people typed and puts the error next to the
					email. The other forms were already fine.
				</p>
				<div
					style={playStep(20)}
					className="play-step flex items-center justify-between gap-3 rounded-xl border border-ember/20 bg-ember/8 py-3 pr-3 pl-3.5"
				>
					<div>
						<p>Merge the sign-up fix?</p>
						<p className="text-[0.8125rem] text-ember-ink">
							<Trans>5 checks passed</Trans>
						</p>
					</div>
					<MergeChip ember />
				</div>
				<div className="mt-auto flex h-11 shrink-0 items-center justify-between rounded-xl border border-border pr-2 pl-3.5 text-muted-foreground">
					<Trans>Reply</Trans>
					<IconTile tone="ink">
						<ArrowUp strokeWidth={1.5} className="size-[0.9375rem]" />
					</IconTile>
				</div>
			</div>
		</div>
	);
}
