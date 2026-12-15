import { Trans } from "@lingui/react/macro";
import { Hourglass } from "lucide-react";

export function SetupRunningNotice() {
	return (
		<div className="flex items-center gap-x-3 px-3 py-2">
			<span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-foreground/70">
				<Hourglass className="size-4" />
			</span>
			<div className="min-w-0 flex-1 font-sans">
				<output className="block font-medium text-[13px] text-foreground">
					<Trans>Setting up this environment in the background</Trans>
				</output>
				<div className="text-[12px] text-muted-foreground">
					<Trans>
						This can take 30 minutes or more. You don't need to stay here:
						Paradev notifies you if the agent has a question and when the
						environment is ready.
					</Trans>
				</div>
			</div>
		</div>
	);
}
