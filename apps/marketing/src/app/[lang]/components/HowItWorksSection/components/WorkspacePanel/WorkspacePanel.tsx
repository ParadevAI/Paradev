import { Trans } from "@lingui/react/macro";
import {
	CircleCheck,
	FileCode2,
	FileText,
	Folder,
	GitBranch,
	Laptop,
} from "lucide-react";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { LinkExample } from "./components/LinkExample";

interface WorkspacePanelProps {
	chapter: "report" | "workspace" | "changes" | "pull-request";
}

export function WorkspacePanel({ chapter }: WorkspacePanelProps) {
	const showNotes = chapter === "report" || chapter === "pull-request";

	return (
		<div className="@container w-full min-w-0 overflow-hidden rounded-[14px] border border-white/15 bg-[#171717] text-left font-sans text-[13px] text-neutral-200 shadow-[0_16px_48px_-12px_#0009,0_3px_8px_#0003] [&_svg]:shrink-0 [&_svg]:stroke-[1.7]">
			<div className="grid h-12 grid-cols-[1fr_auto_1fr] items-center gap-3 whitespace-nowrap border-white/10 border-b bg-[#202020] px-3 shadow-[inset_0_1px_0_#ffffff08] @sm:px-5">
				<div aria-hidden="true" className="flex gap-1.5">
					<span className="size-2.5 rounded-full bg-[#ff5f57]" />
					<span className="size-2.5 rounded-full bg-[#febc2e]" />
					<span className="size-2.5 rounded-full bg-[#28c840]" />
				</div>
				<div className="flex items-center gap-2 font-medium">
					{showNotes ? (
						<>
							<FileText className="size-4 text-neutral-400" />
							notes.md
						</>
					) : (
						<>
							<span className="hidden items-center gap-2 text-neutral-400 @md:flex">
								<Folder className="size-4" />
								paradev
								<span className="mx-1 text-neutral-500">/</span>
							</span>
							<GitBranch className="size-4 text-neutral-400" />
							fix/pasted-links
						</>
					)}
				</div>
				<div className="hidden items-center justify-end gap-1.5 text-neutral-400 text-xs @xs:flex">
					{showNotes ? (
						<Trans>Markdown</Trans>
					) : (
						<>
							<Laptop className="size-4" />
							<Trans>Local</Trans>
						</>
					)}
				</div>
			</div>

			{showNotes && <LinkExample compare={chapter === "pull-request"} />}

			{chapter === "workspace" && (
				<div className="space-y-4 px-4 py-6 @sm:px-8 @sm:py-8">
					<div className="flex items-center gap-2 font-medium text-sm">
						<AgentLogo agent="codex" />
						Codex
						<span className="text-neutral-500">/</span>
						<Trans>Chat</Trans>
					</div>
					<div className="space-y-4 rounded-xl border border-white/10 bg-[#222] p-4 shadow-sm @sm:p-5">
						<div className="flex w-fit items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs">
							<FileText className="size-3.5 text-neutral-400" />
							notes.md
						</div>
						<p className="text-pretty text-base text-neutral-100 leading-relaxed @sm:text-lg">
							<Trans>
								Keep text typed after a pasted URL out of the link. Add a
								regression test.
							</Trans>
						</p>
					</div>
				</div>
			)}

			{chapter === "changes" && (
				<>
					<div className="flex items-center gap-2 px-3 py-4 @xs:px-5">
						<FileCode2 className="size-4 text-blue-300" />
						<span className="font-medium">markdown-attributes.ts</span>
						<span className="ml-auto hidden text-neutral-400 @xs:inline">
							<Trans>Changes</Trans>
						</span>
					</div>
					<code className="block bg-black/20 py-3 text-xs leading-7 @xs:text-sm @lg:text-base @lg:leading-8 [&>span]:grid [&>span]:grid-cols-[2.5rem_1fr] [&>span]:pr-2 @sm:[&>span]:grid-cols-[4.5rem_1fr]">
						<span>
							<span aria-hidden="true" className="text-center text-neutral-500">
								24
							</span>
							<span>
								<span className="text-violet-300">export const</span>{" "}
								<span className="text-blue-300">SafeLink</span> = Link.
								<span className="text-amber-200">extend</span>({"{"}
							</span>
						</span>
						<span aria-hidden="true" className="text-center text-neutral-500">
							···
						</span>
						<span className="bg-[#58da98]/15">
							<span aria-hidden="true" className="text-center text-[#78e5aa]">
								27
							</span>
							<span className="text-[#98efbe]">
								+ inclusive: <span className="text-white">false</span>,
							</span>
						</span>
						<span>
							<span aria-hidden="true" className="text-center text-neutral-500">
								29
							</span>
							<span className="pl-[2ch]">
								<span className="text-amber-200">addAttributes</span>() {"{"}
							</span>
						</span>
					</code>
					<div className="flex flex-wrap items-center justify-between gap-2 border-white/10 border-t px-3 py-4 @xs:px-5">
						<span>markdown-attributes.test.ts</span>
						<span className="flex items-center gap-1.5 font-medium text-[#78e5aa]">
							<CircleCheck className="size-4" />
							<Trans>Passed</Trans>
						</span>
					</div>
				</>
			)}
		</div>
	);
}
