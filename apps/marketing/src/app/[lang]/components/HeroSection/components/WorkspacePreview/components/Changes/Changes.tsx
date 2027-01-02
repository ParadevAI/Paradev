import { Trans } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { LuFileCode, LuFileDiff } from "react-icons/lu";
import type { Workspace } from "../../constants";

const LINE_STYLE = {
	"+": "border-[#58da98] bg-[#58da98]/10 text-[#58da98]",
	"-": "border-[#ff6557] bg-[#ff6557]/10 text-[#ff8579]",
	" ": "border-transparent",
};

const TOKEN =
	/("[^"]*"|\b(?:async|await|const|export|function|return|string)\b|\w+(?=\())/;

function highlight(code: string) {
	return code.split(TOKEN).map((part, index, parts) => {
		if (index % 2 === 0) return part;
		const color = part.startsWith('"')
			? "text-[#eec28f]"
			: parts[index + 1]?.startsWith("(")
				? "text-[#94c4ff]"
				: "text-[#cdabff]";
		return (
			<span key={part} className={color}>
				{part}
			</span>
		);
	});
}

export function Changes({ path, diff }: Pick<Workspace, "path" | "diff">) {
	const { formatNumber } = useFormat();
	const added = diff.filter(([, sign]) => sign === "+").length;
	const removed = diff.filter(([, sign]) => sign === "-").length;

	return (
		<div className="min-w-0 bg-[#161616] @xl:col-span-2 @min-[60rem]:col-span-1">
			<div className="flex min-h-11 items-center gap-2 border-b border-white/[0.07] px-4 py-2 font-medium tabular-nums">
				<LuFileDiff aria-hidden className="size-4 text-neutral-400" />
				<Trans>Changes</Trans>
				<span className="ml-auto text-[#58da98]">+{formatNumber(added)}</span>
				{removed > 0 && (
					<span className="text-[#ff8579]">−{formatNumber(removed)}</span>
				)}
			</div>
			<div className="m-2 overflow-hidden rounded-lg border border-white/[0.07] bg-[#0e0e0e] font-mono text-[13px] @xl:m-3">
				<div className="flex items-center gap-2 bg-white/[0.045] px-3 py-2 text-neutral-200">
					<LuFileCode aria-hidden className="size-4 text-neutral-400" />
					{path}
				</div>
				<code className="block py-2 leading-[23px]">
					{diff.map(([line, sign, code]) => (
						<span
							key={`${sign}${line}`}
							className={`flex gap-2 border-l-2 px-2 ${LINE_STYLE[sign]}`}
						>
							<span
								aria-hidden
								className="hidden w-5 shrink-0 text-right text-neutral-400 @sm:inline"
							>
								{formatNumber(line)}
							</span>
							<span className="w-2 shrink-0">{sign}</span>
							<span className="whitespace-pre-wrap text-neutral-300">
								{highlight(code)}
							</span>
						</span>
					))}
				</code>
			</div>
		</div>
	);
}
