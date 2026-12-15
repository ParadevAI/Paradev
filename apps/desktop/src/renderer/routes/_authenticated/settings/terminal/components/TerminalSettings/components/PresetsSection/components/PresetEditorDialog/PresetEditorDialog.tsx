import { Trans, useLingui } from "@lingui/react/macro";
import type { HostAgentConfig } from "@superset/host-service/settings";
import type { ExecutionMode, TerminalPreset } from "@superset/local-db";
import { Alert, AlertDescription } from "@superset/ui/alert";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { Switch } from "@superset/ui/switch";
import { ExternalLink, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { HiExclamationTriangle, HiOutlineFolderOpen } from "react-icons/hi2";
import {
	findLinkedAgent,
	resolvePresetLaunchCommands,
} from "renderer/lib/agent-launch-command";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { PresetColumnKey } from "renderer/routes/_authenticated/settings/presets/types";
import { isAbsoluteFilesystemPath } from "shared/absolute-paths";
import { CommandsEditor } from "../../../PresetRow/components/CommandsEditor";
import type { AutoApplyField } from "../../constants";
import type { PresetProjectOption } from "../../preset-project-options";
import { ProjectTargetingField } from "./components/ProjectTargetingField";

interface PresetWithAgent extends TerminalPreset {
	agentId?: string;
}

interface PresetEditorDialogProps {
	preset: TerminalPreset | null;
	projects: PresetProjectOption[];

	agents?: HostAgentConfig[];
	onEditAgent: (id: string) => void;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onDeletePreset: () => void;
	onFieldChange: (column: PresetColumnKey, value: string) => void;
	onFieldBlur: (column: PresetColumnKey) => void;
	onProjectIdsChange: (projectIds: string[] | null) => void;
	onDirectorySelect: (path: string) => void;
	onCommandsChange: (commands: string[]) => void;
	onCommandsBlur: () => void;
	onModeChange: (mode: ExecutionMode) => void;
	onToggleAutoApply: (field: AutoApplyField, enabled: boolean) => void;
	onToggleWorkspaceRun: (enabled: boolean) => void;
	modeValue: ExecutionMode;
	hasMultipleCommands: boolean;
	isWorkspaceRun: boolean;
	isWorkspaceCreation: boolean;
	isNewTab: boolean;
}

interface DialogRowProps {
	label: string;
	hint?: React.ReactNode;
	htmlFor?: string;
	stacked?: boolean;
	children: React.ReactNode;
}

function DialogRow({
	label,
	hint,
	htmlFor,
	stacked,
	children,
}: DialogRowProps) {
	if (stacked) {
		return (
			<div className="py-2.5 space-y-2">
				<div className="space-y-0.5">
					<Label htmlFor={htmlFor} className="text-sm font-medium">
						{label}
					</Label>
					{hint && <p className="text-xs text-muted-foreground">{hint}</p>}
				</div>
				{children}
			</div>
		);
	}
	return (
		<div className="flex items-start justify-between gap-6 py-2.5">
			<div className="min-w-0 flex-1">
				<Label htmlFor={htmlFor} className="text-sm font-medium">
					{label}
				</Label>
				{hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
			</div>
			<div className="w-72 shrink-0">{children}</div>
		</div>
	);
}

interface SegmentedOption<T extends string> {
	value: T;
	label: string;
}

interface SegmentedProps<T extends string> {
	value: T;
	onChange: (value: T) => void;
	options: SegmentedOption<T>[];
	className?: string;
}

function Segmented<T extends string>({
	value,
	onChange,
	options,
	className,
}: SegmentedProps<T>) {
	return (
		<div
			className={`inline-flex rounded-md border border-border overflow-hidden w-full ${className ?? ""}`.trim()}
		>
			{options.map((option, idx) => (
				<button
					key={option.value}
					type="button"
					onClick={() => onChange(option.value)}
					className={`flex-1 px-3 py-1 text-xs font-medium transition-colors ${
						idx > 0 ? "border-l border-border" : ""
					} ${
						value === option.value
							? "bg-accent text-accent-foreground"
							: "bg-transparent text-muted-foreground hover:bg-accent/50"
					}`}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

export function PresetEditorDialog({
	preset,
	projects,
	agents,
	onEditAgent,
	open,
	onOpenChange,
	onDeletePreset,
	onFieldChange,
	onFieldBlur,
	onProjectIdsChange,
	onDirectorySelect,
	onCommandsChange,
	onCommandsBlur,
	onModeChange,
	onToggleAutoApply,
	onToggleWorkspaceRun,
	modeValue,
	hasMultipleCommands,
	isWorkspaceRun,
	isWorkspaceCreation,
	isNewTab,
}: PresetEditorDialogProps) {
	const { t } = useLingui();
	const linkedAgent = useMemo(() => {
		const presetAgentId = (preset as PresetWithAgent | null)?.agentId;
		return findLinkedAgent(agents, presetAgentId);
	}, [preset, agents]);
	const linkedAgentId = (preset as PresetWithAgent | null)?.agentId;
	const liveCommands = useMemo(
		() =>
			preset
				? resolvePresetLaunchCommands(preset as PresetWithAgent, agents)
				: [],
		[preset, agents],
	);
	const selectDirectory = electronTrpc.window.selectDirectory.useMutation();
	const trimmedCwd = preset?.cwd.trim() ?? "";
	const isAbsolutePath = isAbsoluteFilesystemPath(trimmedCwd);
	const browseDefaultPath = isAbsolutePath ? trimmedCwd : undefined;
	const { data: directoryStatus } =
		electronTrpc.window.getDirectoryStatus.useQuery(
			{ path: trimmedCwd },
			{
				enabled: open && Boolean(trimmedCwd) && isAbsolutePath,
				staleTime: 5_000,
			},
		);

	const handleBrowseDirectory = async () => {
		const result = await selectDirectory.mutateAsync({
			title: t({
				message: "Select terminal script directory",
			}),
			defaultPath: browseDefaultPath,
		});
		if (!result.canceled && result.path) {
			onDirectorySelect(result.path);
		}
	};

	const launchModeOptions = hasMultipleCommands
		? [
				{
					value: "sequential",
					label: t({
						message: "All in current tab",
					}),
				},
				{
					value: "split-pane",
					label: t({
						message: "All in current tab (split panes)",
					}),
				},
				{
					value: "new-tab",
					label: t({
						message: "Each in its own new tab",
					}),
				},
				{
					value: "new-tab-split-pane",
					label: t({
						message: "All in a new tab (split panes)",
					}),
				},
			]
		: [
				{
					value: "split-pane",
					label: t({
						message: "Open in current tab",
					}),
				},
				{
					value: "new-tab",
					label: t({
						message: "Open in new tab",
					}),
				},
			];
	const launchModeValue = hasMultipleCommands
		? modeValue
		: modeValue === "split-pane" || modeValue === "sequential"
			? "split-pane"
			: "new-tab";

	const directoryAlert =
		trimmedCwd && isAbsolutePath && directoryStatus?.exists === false ? (
			<Alert variant="destructive">
				<HiExclamationTriangle />
				<AlertDescription>
					<Trans>
						This directory does not exist. The terminal script will fall back to
						the workspace root.
					</Trans>
				</AlertDescription>
			</Alert>
		) : trimmedCwd &&
			isAbsolutePath &&
			directoryStatus?.exists &&
			!directoryStatus.isDirectory ? (
			<Alert variant="destructive">
				<HiExclamationTriangle />
				<AlertDescription>
					<Trans>This path exists, but it is not a directory.</Trans>
				</AlertDescription>
			</Alert>
		) : null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange} modal>
			<DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
				{preset ? (
					<>
						<DialogHeader>
							<DialogTitle>
								{(linkedAgent?.label ?? preset.name).trim() ||
									t({
										message: "Edit script",
									})}
							</DialogTitle>
							<DialogDescription className="sr-only">
								<Trans>
									Configure commands, availability, and launch behavior for this
									terminal script.
								</Trans>
							</DialogDescription>
						</DialogHeader>

						<div className="space-y-3">
							{linkedAgentId ? (
								<div className="py-2.5 space-y-2">
									<div className="flex items-center justify-between gap-3">
										<span className="text-sm font-medium">
											<Trans>Command</Trans>
										</span>
										<button
											type="button"
											onClick={() => onEditAgent(linkedAgentId)}
											className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
										>
											<Trans>
												Open{" "}
												{linkedAgent?.label ??
													t({
														message: "agent settings",
													})}
											</Trans>
											<ExternalLink className="size-3" />
										</button>
									</div>
									<div className="min-w-0 rounded-md border border-border bg-muted/30 px-3 py-2 font-mono text-xs">
										{liveCommands.length > 0 ? (
											liveCommands.map((command, index) => (
												<div
													// biome-ignore lint/suspicious/noArrayIndexKey: stable order, duplicates allowed
													key={index}
													className="break-all whitespace-pre-wrap text-foreground"
												>
													{command || "—"}
												</div>
											))
										) : (
											<div className="text-foreground">—</div>
										)}
									</div>
									{!linkedAgent && (
										<p className="text-xs text-muted-foreground">
											<Trans>
												The linked agent is missing or disabled. Showing the
												snapshot.
											</Trans>
										</p>
									)}
								</div>
							) : (
								<>
									<DialogRow
										label={t({
											message: "Name",
										})}
										htmlFor="preset-name"
									>
										<Input
											id="preset-name"
											value={preset.name}
											onChange={(e) => onFieldChange("name", e.target.value)}
											onBlur={() => onFieldBlur("name")}
											placeholder={t({
												message: "e.g. Dev server",
											})}
										/>
									</DialogRow>

									<DialogRow
										label={t({
											message: "Description",
										})}
										htmlFor="preset-description"
										hint={t({
											message:
												"Optional context shown in the terminal scripts list.",
										})}
									>
										<Input
											id="preset-description"
											value={preset.description ?? ""}
											onChange={(e) =>
												onFieldChange("description", e.target.value)
											}
											onBlur={() => onFieldBlur("description")}
											placeholder={t({
												message: "Optional",
											})}
										/>
									</DialogRow>

									<DialogRow
										label={t({
											message: "Commands",
										})}
										hint={t({
											message:
												"One command per row. Add multiple to launch a grouped terminal script.",
										})}
										stacked
									>
										<CommandsEditor
											commands={preset.commands}
											onChange={onCommandsChange}
											onBlur={onCommandsBlur}
											placeholder={t({
												message: "e.g. bun run dev",
											})}
										/>
									</DialogRow>
								</>
							)}

							<DialogRow
								label={t({
									message: "Applies to",
								})}
								hint={t({
									message: "Where this terminal script is available.",
								})}
							>
								<ProjectTargetingField
									projectIds={preset.projectIds}
									projects={projects}
									preferredProjectId={null}
									onChange={onProjectIdsChange}
								/>
							</DialogRow>

							<DialogRow
								label={t({
									message: "Directory",
								})}
								htmlFor="preset-directory"
								hint={t({
									message:
										"Use a workspace-relative path or an absolute folder.",
								})}
							>
								<div className="flex items-center gap-2">
									<Input
										id="preset-directory"
										value={preset.cwd}
										onChange={(e) => onFieldChange("cwd", e.target.value)}
										onBlur={() => onFieldBlur("cwd")}
										placeholder="./apps/web"
										className="flex-1"
									/>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={handleBrowseDirectory}
										disabled={selectDirectory.isPending}
										aria-label={t({
											message: "Browse for directory",
										})}
									>
										<HiOutlineFolderOpen className="size-4" />
									</Button>
								</div>
							</DialogRow>

							{directoryAlert && (
								<div className="px-4 pb-4">{directoryAlert}</div>
							)}

							<DialogRow
								label={t({
									message: "Launch mode",
								})}
								hint={
									hasMultipleCommands
										? t({
												message: "How grouped commands open.",
											})
										: t({
												message: "How the command opens.",
											})
								}
							>
								{hasMultipleCommands ? (
									<Select
										value={launchModeValue}
										onValueChange={(value) =>
											onModeChange(value as ExecutionMode)
										}
									>
										<SelectTrigger size="sm" className="w-full">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{launchModeOptions.map((option) => (
												<SelectItem key={option.value} value={option.value}>
													{option.label}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								) : (
									<Segmented
										value={launchModeValue}
										onChange={(value) => onModeChange(value as ExecutionMode)}
										options={[
											{
												value: "split-pane",
												label: t({
													message: "Current tab",
												}),
											},
											{
												value: "new-tab",
												label: t({
													message: "New tab",
												}),
											},
										]}
									/>
								)}
							</DialogRow>

							<DialogRow
								label={t({
									message: "Use as workspace run",
								})}
								htmlFor="preset-workspace-run"
								hint={t({
									message:
										"Makes the Run button launch this terminal script for matching projects.",
								})}
							>
								<div className="flex justify-end">
									<Switch
										id="preset-workspace-run"
										checked={isWorkspaceRun}
										onCheckedChange={onToggleWorkspaceRun}
									/>
								</div>
							</DialogRow>

							<DialogRow
								label={t({
									message: "Auto-run on workspace creation",
								})}
								htmlFor="preset-workspace-autostart"
								hint={t({
									message:
										"Launch this terminal script when a new workspace is created.",
								})}
							>
								<div className="flex justify-end">
									<Switch
										id="preset-workspace-autostart"
										checked={isWorkspaceCreation}
										onCheckedChange={(checked) =>
											onToggleAutoApply("applyOnWorkspaceCreated", checked)
										}
									/>
								</div>
							</DialogRow>

							<DialogRow
								label={t({
									message: "Auto-run on new tab",
								})}
								htmlFor="preset-tab-autostart"
								hint={t({
									message:
										"Launch this terminal script whenever a new terminal tab opens.",
								})}
							>
								<div className="flex justify-end">
									<Switch
										id="preset-tab-autostart"
										checked={isNewTab}
										onCheckedChange={(checked) =>
											onToggleAutoApply("applyOnNewTab", checked)
										}
									/>
								</div>
							</DialogRow>
						</div>

						<DialogFooter className="sm:justify-between">
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={onDeletePreset}
								className="text-destructive hover:bg-destructive/10 hover:text-destructive"
							>
								<Trash2 className="size-4" />
								<Trans>Delete script</Trans>
							</Button>
							<Button
								type="button"
								size="sm"
								onClick={() => onOpenChange(false)}
							>
								<Trans>Done</Trans>
							</Button>
						</DialogFooter>
					</>
				) : null}
			</DialogContent>
		</Dialog>
	);
}
