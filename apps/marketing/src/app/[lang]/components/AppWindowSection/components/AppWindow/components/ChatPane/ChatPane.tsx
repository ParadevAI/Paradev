import { Trans } from "@lingui/react/macro";
import {
	LuCornerDownLeft,
	LuEye,
	LuPencil,
	LuPlus,
	LuSquareTerminal,
} from "react-icons/lu";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { MockButton } from "@/app/[lang]/components/MockButton";

const STEP_CLASS =
	"flex items-center gap-2.5 text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0";
const CODE_CLASS = "font-mono text-foreground/90 text-xs";

export function ChatPane() {
	"use no memo";

	return (
		<div className="flex min-w-[24rem] flex-1 flex-col sm:min-w-0">
			<div className="flex h-11 shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap border-border border-b px-2">
				<span className="flex h-7 items-center gap-2 rounded-md bg-foreground/10 px-2.5 text-foreground">
					<AgentLogo agent="claude" />
					Settings → modal
				</span>
				<span className="flex h-7 items-center gap-2 px-2.5 text-muted-foreground">
					<LuSquareTerminal className="size-4" />
					<Trans>Terminal</Trans>
				</span>
				<LuPlus className="size-4 shrink-0 text-muted-foreground" />
			</div>

			<div className="flex flex-1 flex-col gap-6 p-5 sm:p-7">
				<p className="ml-auto max-w-[26rem] rounded-xl bg-foreground/[0.07] px-4 py-3 text-foreground">
					<Trans>
						Move Settings into a modal so people don't leave their workspace.
						Keep the search filtering, and make ⌘, open it from anywhere.
					</Trans>
				</p>

				<p className="text-foreground">
					<Trans>
						Plan: extract <code className={CODE_CLASS}>SettingsPage</code> into{" "}
						<code className={CODE_CLASS}>SettingsDialog</code>, route ⌘, through
						the global hotkey layer, keep search as-is. Starting now.
					</Trans>
				</p>

				<div className="flex flex-col gap-3">
					<p className={STEP_CLASS}>
						<LuEye />
						<Trans>Read 3 files</Trans>
					</p>
					<p className={STEP_CLASS}>
						<LuPencil />
						<span>
							<Trans>
								Edited <code className={CODE_CLASS}>SettingsDialog.tsx</code>
							</Trans>
						</span>
						<span className="font-mono text-success text-xs">+86</span>
					</p>
					<p className={STEP_CLASS}>
						<LuSquareTerminal />
						<span>
							<Trans>
								Ran <code className={CODE_CLASS}>bun test settings</code> · 15
								passed
							</Trans>
						</span>
					</p>
				</div>

				<div className="rounded-xl border border-warning/30 bg-warning/[0.04] p-4">
					<p className="flex items-center gap-2.5 font-medium text-foreground">
						<LuSquareTerminal className="size-4 shrink-0 text-warning" />
						<Trans>Run this command?</Trans>
					</p>
					<p className="mt-3 rounded-md bg-black/40 px-3 py-2 font-mono text-foreground/90 text-xs">
						git push -u origin settings-modal
					</p>
					<div className="mt-3 flex flex-wrap justify-end gap-2">
						<MockButton>
							<Trans>Deny</Trans>
						</MockButton>
						<MockButton>
							<Trans>Allow for session</Trans>
						</MockButton>
						<MockButton primary>
							<Trans>Run once</Trans>
						</MockButton>
					</div>
				</div>
			</div>

			<div className="m-4 mt-0 flex items-center justify-between rounded-xl bg-foreground/[0.06] py-3 pr-3 pl-4 text-muted-foreground">
				<Trans>Reply to Claude Code…</Trans>
				<span className="flex size-7 items-center justify-center rounded-md bg-foreground/10">
					<LuCornerDownLeft className="size-4" />
				</span>
			</div>
		</div>
	);
}
