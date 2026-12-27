import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { HiOutlineCloud } from "react-icons/hi2";
import { cn } from "../../../../../../lib/utils";

interface DemoWorkspace {
	repository: string;
	prompt: ReactNode;
	running: boolean;
}

const WORKSPACES: DemoWorkspace[] = [
	{
		repository: "acme/web",
		prompt: <Trans>Fix the typo in the page title</Trans>,
		running: true,
	},
	{
		repository: "acme/api",
		prompt: <Trans>Add rate limits to the public API</Trans>,
		running: true,
	},
	{
		repository: "acme/docs",
		prompt: <Trans>Update the setup guide</Trans>,
		running: false,
	},
];

export function CloudWorkspacesDemo() {
	return (
		<div className="flex h-full w-full items-center justify-center">
			<div className="w-[300px] max-w-[calc(100%-2rem)] overflow-hidden rounded-lg border border-border bg-card/90 shadow-2xl backdrop-blur-sm">
				<div className="flex items-center gap-2 border-b border-border/50 bg-muted/80 px-4 py-3">
					<div className="flex gap-1.5">
						<div className="size-2.5 rounded-full bg-[#ff5f57]" />
						<div className="size-2.5 rounded-full bg-[#febc2e]" />
						<div className="size-2.5 rounded-full bg-[#28c840]" />
					</div>
					<span className="ml-1 text-xs text-muted-foreground">
						<Trans>Cloud workspaces</Trans>
					</span>
				</div>
				<div className="space-y-1.5 p-3">
					{WORKSPACES.map((workspace) => (
						<div
							className="flex items-center gap-2.5 rounded bg-foreground/5 px-2.5 py-2"
							key={workspace.repository}
						>
							<HiOutlineCloud className="size-4 shrink-0 text-sky-400" />
							<div className="min-w-0 flex-1">
								<div className="truncate text-xs text-foreground/90">
									{workspace.prompt}
								</div>
								<div className="text-[10px] text-muted-foreground">
									{workspace.repository}
								</div>
							</div>
							<span
								className={cn(
									"shrink-0 text-[10px]",
									workspace.running
										? "text-emerald-400"
										: "text-muted-foreground",
								)}
							>
								{workspace.running ? (
									<Trans>running</Trans>
								) : (
									<Trans>done</Trans>
								)}
							</span>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
