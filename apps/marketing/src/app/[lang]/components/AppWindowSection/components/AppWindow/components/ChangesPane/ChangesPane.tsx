import { Plural, Trans } from "@lingui/react/macro";
import {
	LuChevronDown,
	LuChevronRight,
	LuGitCommitHorizontal,
	LuGitPullRequest,
} from "react-icons/lu";
import { DiffLines } from "@/app/[lang]/components/DiffLines";
import { MockButton } from "@/app/[lang]/components/MockButton";
import { CHANGED_FILES } from "./constants";

const sum = (values: (number | undefined)[]) =>
	values.reduce<number>((total, value) => total + (value ?? 0), 0);

const ADDED = sum(CHANGED_FILES.map(({ added }) => added));
const REMOVED = sum(CHANGED_FILES.map(({ removed }) => removed));

export function ChangesPane() {
	return (
		<div className="hidden w-[25rem] shrink-0 flex-col border-border border-l xl:flex">
			<div className="flex h-11 shrink-0 items-center gap-3 border-border border-b px-4">
				<span className="text-foreground">
					<Trans>Changes</Trans>
				</span>
				<span className="text-muted-foreground">
					<Plural value={CHANGED_FILES.length} one="# file" other="# files" />
				</span>
				<span className="ml-auto flex gap-2 font-mono text-xs">
					<span className="text-success">+{ADDED}</span>
					<span className="text-destructive">−{REMOVED}</span>
				</span>
			</div>
			<div className="min-h-0 flex-1 overflow-hidden">
				{CHANGED_FILES.map(({ path, added, removed, lines }) => (
					<div key={path} className="border-border border-b">
						<p className="flex h-10 items-center gap-2 px-3 font-mono text-foreground/90 text-xs">
							{lines ? (
								<LuChevronDown className="size-4 text-muted-foreground" />
							) : (
								<LuChevronRight className="size-4 text-muted-foreground" />
							)}
							<span className="min-w-0 flex-1 truncate">{path}</span>
							{added && <span className="text-success">+{added}</span>}
							{removed && <span className="text-destructive">−{removed}</span>}
						</p>
						{lines && (
							<div className="pb-3">
								<DiffLines lines={lines} />
							</div>
						)}
					</div>
				))}
			</div>
			<div className="grid shrink-0 grid-cols-2 gap-2 p-3">
				<MockButton>
					<LuGitCommitHorizontal className="size-4" />
					<Trans>Commit</Trans>
				</MockButton>
				<MockButton primary>
					<LuGitPullRequest className="size-4" />
					<Trans>Create PR</Trans>
				</MockButton>
			</div>
		</div>
	);
}
