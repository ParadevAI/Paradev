"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import {
	LuBookMarked,
	LuGitBranch,
	LuLayers,
	LuMessageSquare,
	LuPencil,
	LuSquareTerminal,
} from "react-icons/lu";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { Changes } from "./components/Changes";
import { WORKSPACES, type Workspace } from "./constants";

export function WorkspacePreview() {
	const { t } = useLingui();
	const [selected, setSelected] = useState<Workspace>(WORKSPACES[0]);

	return (
		<section
			aria-label={t({ message: "Preview" })}
			className="@container mx-auto w-full max-w-[1160px] overflow-hidden rounded-xl border border-white/20 bg-[#101010] text-left [font-family:system-ui] text-[14px] leading-5 text-neutral-100 shadow-[0_16px_60px_-12px_rgba(0,0,0,0.7)] [overflow-wrap:anywhere] [&_svg]:shrink-0 [&_svg]:stroke-[1.5]"
		>
			<div className="flex min-h-11 items-center gap-3 border-b border-white/10 px-3 py-2 text-[13px] @md:grid @md:grid-cols-[1fr_auto_1fr] @md:px-4">
				<div aria-hidden="true" className="flex gap-1.5 @md:gap-2">
					<span className="size-2.5 rounded-full bg-[#ff5f57] @md:size-3" />
					<span className="size-2.5 rounded-full bg-[#febc2e] @md:size-3" />
					<span className="size-2.5 rounded-full bg-[#28c840] @md:size-3" />
				</div>
				<div className="flex flex-wrap items-center gap-x-3 font-medium">
					<span className="flex items-center gap-2">
						<LuBookMarked
							aria-hidden
							className="hidden size-4 text-neutral-400 @md:block"
						/>
						acme/web
					</span>
					<span className="flex items-center gap-1.5 font-mono text-neutral-300 @md:border-l @md:border-white/20 @md:pl-3">
						<LuGitBranch aria-hidden className="size-3.5" />
						{selected.branch}
					</span>
				</div>
			</div>

			<div className="grid grid-cols-1 gap-px bg-neutral-800 @xl:grid-cols-[14.5rem_1fr] @min-[60rem]:grid-cols-[15rem_1fr_1.1fr]">
				<div className="bg-[#121212] px-2 pb-2">
					<div className="flex h-11 items-center gap-2 px-2.5 font-medium text-neutral-300">
						<LuLayers aria-hidden className="size-4" />
						<Trans>Workspaces</Trans>
					</div>
					<div className="flex flex-col gap-1">
						{WORKSPACES.map((workspace) => (
							<button
								key={workspace.branch}
								type="button"
								aria-pressed={workspace === selected}
								onClick={() => setSelected(workspace)}
								className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-brand-light aria-pressed:bg-white/10 @xl:py-3.5 [&_img]:mt-0.5"
							>
								<AgentLogo agent={workspace.agent} />
								<span>
									<span className="block font-medium">
										{t(workspace.title)}
									</span>
									<span className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-neutral-400">
										{workspace.name}
										<span className="flex items-center gap-1.5">
											{workspace.status === "working" ? (
												<>
													<span className="size-1.5 shrink-0 rounded-full bg-[#58da98]" />
													<Trans context="agent status">Working</Trans>
												</>
											) : (
												<>
													<span className="size-1.5 shrink-0 rounded-full bg-[#ffb02b]" />
													<Trans context="agent status">Needs you</Trans>
												</>
											)}
										</span>
									</span>
								</span>
							</button>
						))}
					</div>
				</div>

				<div
					aria-live="polite"
					aria-atomic="true"
					className="min-w-0 bg-[#161616]"
				>
					<div className="flex min-h-11 items-center gap-2 border-b border-white/[0.07] px-4 py-2 font-medium">
						<LuMessageSquare aria-hidden className="size-4 text-neutral-400" />
						{t(selected.title)}
					</div>
					<div className="flex flex-col gap-5 px-4 py-5 leading-[1.5] text-neutral-200 @xl:px-6 @xl:text-[15px]">
						<div className="flex max-w-[90%] flex-col items-end gap-1 self-end">
							<span className="text-[13px] text-neutral-400">
								<Trans>You</Trans>
							</span>
							<p className="rounded-[10px] bg-white/[0.065] px-3.5 py-2.5">
								{t(selected.prompt)}
							</p>
						</div>
						<div className="space-y-2">
							<div className="flex items-center gap-2 text-[14px] font-medium text-neutral-100">
								<AgentLogo agent={selected.agent} />
								{selected.name}
							</div>
							<p>{t(selected.reply)}</p>
						</div>
						<div className="space-y-2 text-[13px] text-neutral-400">
							<div className="flex items-center gap-2">
								<LuPencil aria-hidden className="size-4" />
								<Trans>Edited</Trans>
								<code className="text-neutral-300">{selected.path}</code>
							</div>
							<div className="flex items-center gap-2">
								<LuSquareTerminal aria-hidden className="size-4" />
								<code className="text-neutral-300">{selected.command}</code>
							</div>
						</div>
					</div>
				</div>

				<Changes path={selected.path} diff={selected.diff} />
			</div>
		</section>
	);
}
