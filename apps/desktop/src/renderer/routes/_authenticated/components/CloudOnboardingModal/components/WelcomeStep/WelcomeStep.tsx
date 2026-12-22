import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { LuCloud } from "react-icons/lu";

interface WelcomeStepProps {
	onGetStarted: () => void;
	onSkip?: () => void;
}

export function WelcomeStep({ onGetStarted, onSkip }: WelcomeStepProps) {
	return (
		<>
			<DialogHeader className="px-5 pt-6 pb-4 text-left">
				<span className="mb-2 flex size-9 items-center justify-center rounded-lg border border-border bg-muted/40">
					<LuCloud className="size-4.5" />
				</span>
				<DialogTitle className="text-base leading-tight">
					<Trans>Welcome to cloud</Trans>
				</DialogTitle>
				<DialogDescription className="text-sm leading-snug">
					<Trans>
						Your plan now includes cloud workspaces. Agents run on a machine in
						the cloud, so they keep working when this computer is off.
					</Trans>
				</DialogDescription>
			</DialogHeader>
			<ol className="mx-5 mb-5 divide-y divide-border rounded-md border border-border text-sm">
				<li className="flex gap-3 px-3 py-2.5">
					<span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-[11px] tabular-nums">
						1
					</span>
					<span className="flex flex-col gap-0.5">
						<span className="font-medium">
							<Trans>Connect GitHub</Trans>
						</span>
						<span className="text-xs text-muted-foreground">
							<Trans>
								So cloud workspaces can check out your repositories.
							</Trans>
						</span>
					</span>
				</li>
				<li className="flex gap-3 px-3 py-2.5">
					<span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-[11px] tabular-nums">
						2
					</span>
					<span className="flex flex-col gap-0.5">
						<span className="font-medium">
							<Trans>Add accounts</Trans>
						</span>
						<span className="text-xs text-muted-foreground">
							<Trans>
								The account each agent uses when it runs in the cloud.
							</Trans>
						</span>
					</span>
				</li>
			</ol>
			<DialogFooter className="items-center border-t border-border/70 bg-muted/20 px-5 py-3">
				<span className="flex-1" />
				{onSkip && (
					<Button onClick={onSkip} size="sm" variant="ghost">
						<Trans>Skip</Trans>
					</Button>
				)}
				<Button onClick={onGetStarted} size="sm">
					<Trans>Get started</Trans>
				</Button>
			</DialogFooter>
		</>
	);
}
