import { Plural, Trans } from "@lingui/react/macro";
import {
	LuEllipsis,
	LuFileDiff,
	LuGitCommitHorizontal,
	LuGitPullRequest,
} from "react-icons/lu";
import { FILE_DIFFS, SCENES } from "../../constants";
import type { ActiveDemo } from "../../types";
import { IconButton } from "../IconButton";
import { FileDiff } from "./components/FileDiff";

const COLUMN_WIDTH = 440;
const COLUMN_GAP = 4;

interface RightSidebarProps {
	activeDemo: ActiveDemo;
}

export function RightSidebar({ activeDemo }: RightSidebarProps) {
	const visible = SCENES[activeDemo].showChanges;

	return (
		<div
			className={`shrink-0 overflow-hidden transition-[width,opacity,visibility] duration-300 ease-out motion-reduce:transition-none ${visible ? "opacity-100" : "invisible opacity-0"}`}
			style={{ width: visible ? COLUMN_WIDTH + COLUMN_GAP : 0 }}
			aria-hidden={!visible}
		>
			<div
				className="flex h-full flex-col gap-1"
				style={{ width: COLUMN_WIDTH, marginLeft: COLUMN_GAP }}
			>
				<div className="flex h-8 shrink-0 items-center justify-between">
					<div className="flex items-center gap-1">
						<span className="flex h-7 items-center gap-1.5 rounded-md bg-foreground/10 pr-2.5 pl-2 text-foreground">
							<LuFileDiff className="size-4" />
							<Trans>Changes</Trans>
							<span className="rounded bg-foreground/10 px-[5px] text-[11px] leading-4 text-foreground/80">
								{FILE_DIFFS.length}
							</span>
						</span>
					</div>
					<IconButton icon={LuEllipsis} />
				</div>

				<div className="flex min-h-0 flex-1 flex-col rounded-xl bg-white">
					<div className="flex h-10 shrink-0 items-center justify-between py-1.5 pr-2.5 pl-4">
						<div className="flex items-center gap-2">
							<span className="flex gap-1.5 font-medium tabular-nums">
								<span className="text-emerald-700">+128</span>
								<span className="text-red-700">−41</span>
							</span>
							<span className="text-muted-foreground">
								<Plural
									value={FILE_DIFFS.length}
									one="# file"
									other="# files"
								/>
							</span>
						</div>
						<IconButton icon={LuEllipsis} />
					</div>

					<div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pt-2 pb-3">
						<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
							<div className="flex flex-col gap-3">
								{FILE_DIFFS.map((diff) => (
									<FileDiff key={diff.path} diff={diff} />
								))}
							</div>
						</div>
						<div className="flex shrink-0 gap-2">
							<span className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md font-medium text-foreground/80 ring-1 ring-foreground/15">
								<LuGitCommitHorizontal className="size-4" />
								<Trans>Commit</Trans>
							</span>
							<span className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-ink font-medium text-white">
								<LuGitPullRequest className="size-4" />
								<Trans>Open PR</Trans>
							</span>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
