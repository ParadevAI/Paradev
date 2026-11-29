import { Trans } from "@lingui/react/macro";
import { CommandEmpty, CommandList } from "@superset/ui/command";
import { FileResultItem } from "renderer/components/FileResultItem";
import { useFrameStackStore } from "../../core/frames";
import { useCommandPaletteQuery } from "../CommandPalette/CommandPalette";
import { useQuickOpenStore } from "../QuickOpen";
import { useContentSearch } from "./hooks/useContentSearch";
import { splitPreview } from "./utils/splitPreview";

export function WorkspaceSearchFrame() {
	const query = useCommandPaletteQuery();
	const provider = useQuickOpenStore((s) => s.provider);
	const setOpen = useFrameStackStore((s) => s.setOpen);
	const { matches } = useContentSearch(provider, query);

	return (
		<CommandList>
			<CommandEmpty>
				<Trans>No matches</Trans>
			</CommandEmpty>
			{matches.map((match) => {
				const parts = splitPreview(match.preview, query);
				const id = `${match.absolutePath}:${match.line}:${match.column}`;

				return (
					<FileResultItem
						key={id}
						value={id}
						relativePath={match.relativePath}
						detail={`:${match.line}`}
						preview={
							<code className="w-full truncate pl-[22px] font-mono text-muted-foreground text-xs">
								{parts.before}
								<mark className="bg-transparent font-semibold text-foreground">
									{parts.match}
								</mark>
								{parts.after}
							</code>
						}
						onSelect={() => {
							setOpen(false);
							provider?.onSelectMatch(match.absolutePath, false, {
								line: match.line,
								column: match.column,
							});
						}}
					/>
				);
			})}
		</CommandList>
	);
}
