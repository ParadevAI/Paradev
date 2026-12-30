import { Trans } from "@lingui/react/macro";
import { LuChevronDown, LuCornerDownLeft, LuPaperclip } from "react-icons/lu";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { IconButton } from "../../../IconButton";

export function Composer() {
	return (
		<div className="relative flex flex-col gap-3 rounded-xl bg-white p-[9px] ring-1 ring-foreground/10 shadow-xs">
			<div className="pl-1 text-muted-foreground">
				<Trans>Reply to Claude Code…</Trans>
			</div>
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-1">
					<IconButton icon={LuPaperclip} />
					<span className="flex h-7 items-center gap-1.5 pr-1 pl-1.5 text-[12px] text-foreground/80">
						<Trans>Auto</Trans>
						<LuChevronDown className="size-4 text-foreground/60" />
					</span>
				</div>
				<div className="flex items-center gap-1">
					<span className="flex h-7 items-center gap-1.5 pr-1 pl-1.5 text-[12px] text-foreground/80">
						<AgentLogo agent="claude" />
						<span>
							Claude Code{" "}
							<span className="text-muted-foreground">· Opus 5.5</span>
						</span>
						<LuChevronDown className="size-4 text-foreground/60" />
					</span>
					<span className="flex size-7 items-center justify-center rounded-md bg-foreground/10 text-foreground/60">
						<LuCornerDownLeft className="size-4" />
					</span>
				</div>
			</div>
		</div>
	);
}
