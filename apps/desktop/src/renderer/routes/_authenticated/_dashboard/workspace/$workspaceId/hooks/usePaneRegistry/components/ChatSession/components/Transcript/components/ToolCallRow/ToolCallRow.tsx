import { useLingui } from "@lingui/react/macro";
import type { ToolCall } from "@superset/chat/protocol";
import { ShimmerLabel } from "@superset/ui/ai-elements/shimmer-label";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@superset/ui/collapsible";
import { cn } from "@superset/ui/utils";
import { ChevronRight, CircleDashed } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { PluginIcon } from "renderer/components/PluginIcon";
import { useTranscriptHarness } from "../../providers/TranscriptHarnessProvider";
import { useTranscriptPlugins } from "../../providers/TranscriptPluginsProvider";
import {
	paradevToolChips,
	paradevToolLabel,
} from "../../utils/paradevToolDisplay";
import { toolCallCommand, unwrapShellCommand } from "../../utils/shellIntent";
import { toolTitle } from "../../utils/toolTitle";
import { PluginRecoveryCards } from "../PluginRecoveryCards";
import { ToolContentList } from "../ToolContentList";
import { FileChangeTitle } from "./components/FileChangeTitle";
import { RunningTime } from "./components/RunningTime";
import { ShellIntentTitle } from "./components/ShellIntentTitle";
import { StatusWord } from "./components/StatusWord";

const TITLE_SWEEP_SECONDS = 1.6;

/**
 * One line per call on a rail of steps: what the agent did, a command in
 * mono, a file as a chip that previews its edit, a shell command that only
 * read or searched as that read or search. A running call turns a
 * dashed ring and sweeps its title; a settled one recedes. The line opens
 * what the call produced: a button under the whole row toggles it, so the
 * chip can be a button of its own without one inside the other.
 */
export function ToolCallRow({
	item,
	grouped = false,
}: {
	item: ToolCall;
	grouped?: boolean;
}) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);
	const running = item.status === "running";
	const installedPlugins = useTranscriptPlugins();
	const harness = useTranscriptHarness();
	const { change, command, intent, label, pluginName } = toolTitle(
		item,
		t,
		installedPlugins,
		harness,
	);
	const chips = paradevToolChips(item);
	const triggerLabel = paradevToolLabel(item) ? label : item.title || label;
	const intentCommand =
		intent && !item.content.some((content) => content.type === "terminal")
			? toolCallCommand(item)
			: null;
	const hasBody = item.content.length > 0 || intentCommand !== null;
	const toggle = hasBody ? () => setOpen((value) => !value) : undefined;
	let title: ReactNode;
	if (change) {
		title = (
			<FileChangeTitle
				change={change}
				item={item}
				onToggle={toggle}
				running={running}
				verb={label}
			/>
		);
	} else if (intent) {
		title = <ShellIntentTitle intent={intent} running={running} verb={label} />;
	} else {
		const face = command ? "font-mono text-[13px]" : undefined;
		const verb = command && label !== t`Running` ? t`Running` : null;
		title = running ? (
			<span className="flex min-w-0 items-baseline gap-1.5 truncate">
				{verb && (
					<ShimmerLabel
						className="shrink-0 font-normal"
						duration={TITLE_SWEEP_SECONDS}
					>
						{verb}
					</ShimmerLabel>
				)}
				<ShimmerLabel
					className={cn("min-w-0 shrink truncate font-normal", face)}
					duration={TITLE_SWEEP_SECONDS}
				>
					{label}
				</ShimmerLabel>
			</span>
		) : (
			<span className={cn("min-w-0 truncate", face)}>{label}</span>
		);
	}

	return (
		<Collapsible onOpenChange={setOpen} open={hasBody && open}>
			<div
				className={cn(
					"group/tool relative flex w-full min-w-0 items-center gap-1.5 py-1 font-sans text-sm transition-colors duration-200",
					running ? "text-muted-foreground" : "text-foreground/50",
					hasBody && !running && "hover:text-foreground/80",
				)}
			>
				<CollapsibleTrigger
					aria-label={triggerLabel}
					className="absolute inset-0 rounded focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-1px]"
					disabled={!hasBody}
				/>
				<div className="pointer-events-none relative z-[1] flex min-w-0 flex-1 items-center gap-1.5">
					{running ? (
						<SpinningIcon
							icon={CircleDashed}
							className="size-3.5 shrink-0 animate-spin-slow text-foreground/40 motion-reduce:animate-none"
							strokeWidth={1.75}
						/>
					) : (
						pluginName && (
							<PluginIcon
								className="size-3.5 rounded-sm"
								pluginName={pluginName}
							/>
						)
					)}
					<span
						className="flex min-w-0 items-center gap-1.5"
						data-find-item={item.id}
					>
						{title}
						{chips.map((chip) => (
							<span
								className="min-w-0 max-w-48 truncate rounded bg-foreground/[0.06] px-1.5 py-px text-xs"
								data-chip-kind={chip.kind}
								key={`${chip.kind}:${chip.label}`}
							>
								{chip.label}
							</span>
						))}
					</span>
					{running && <RunningTime startedAtMs={item.startedAtMs} />}
					<StatusWord status={item.status} />
					{hasBody && (
						<ChevronRight
							className={cn(
								"size-3 shrink-0 text-foreground/45 opacity-0 transition group-focus-within/tool:opacity-100 group-hover/tool:opacity-100",
								open && "rotate-90 opacity-100",
							)}
						/>
					)}
				</div>
			</div>
			{hasBody && (
				<CollapsibleContent>
					<div className="mt-1 mb-2 ml-[7px] flex flex-col gap-2 border-border/60 border-l pl-3">
						{intentCommand && (
							<div className="whitespace-pre-wrap break-words font-mono text-muted-foreground text-xs">
								$ {unwrapShellCommand(intentCommand)}
							</div>
						)}
						<ToolContentList
							itemId={item.id}
							items={item.content}
							streaming={running}
						/>
					</div>
				</CollapsibleContent>
			)}
			{!grouped && item.status === "failed" && (
				<PluginRecoveryCards items={[item]} />
			)}
		</Collapsible>
	);
}
