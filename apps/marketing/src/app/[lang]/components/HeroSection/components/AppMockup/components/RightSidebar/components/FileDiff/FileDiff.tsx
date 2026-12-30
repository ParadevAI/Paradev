import { Plural, Trans } from "@lingui/react/macro";
import { LuChevronDown, LuChevronRight, LuFile } from "react-icons/lu";
import type { FileDiffData } from "../../../../types";
import { DiffLine } from "./components/DiffLine";

interface FileDiffProps {
	diff: FileDiffData;
}

export function FileDiff({ diff }: FileDiffProps) {
	const Chevron = diff.rows.length ? LuChevronDown : LuChevronRight;
	return (
		<div className="shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-foreground/10">
			<div className="flex h-8 items-center gap-1.5 bg-foreground/[0.04] pr-2.5 pl-2 font-mono text-[12px] leading-4">
				<Chevron className="size-4 shrink-0 text-foreground/60" />
				<LuFile className="size-4 shrink-0 text-muted-foreground" />
				<span className="min-w-0 flex-1 truncate text-foreground">
					{diff.path}
				</span>
				<span className="text-muted-foreground">M</span>
				<span className="text-emerald-700">+{diff.add}</span>
				{diff.del !== undefined && (
					<span className="text-red-700">−{diff.del}</span>
				)}
				<span className="flex items-center gap-1.5 pl-1.5 font-sans text-[13px] leading-5 text-muted-foreground">
					<span className="size-3.5 rounded ring-1 ring-foreground/25" />
					<Trans>Viewed</Trans>
				</span>
			</div>
			{diff.rows.map((row, index) => {
				const key = `${diff.path}-${index}`;
				if (row.kind === "separator")
					return (
						<div
							key={key}
							className="flex h-6 items-center gap-2.5 bg-foreground/[0.03] pl-3 text-foreground/60"
						>
							<LuChevronDown className="size-4" />
							<Plural
								value={row.lines}
								one="# unmodified line"
								other="# unmodified lines"
							/>
						</div>
					);
				return <DiffLine key={key} row={row} />;
			})}
		</div>
	);
}
