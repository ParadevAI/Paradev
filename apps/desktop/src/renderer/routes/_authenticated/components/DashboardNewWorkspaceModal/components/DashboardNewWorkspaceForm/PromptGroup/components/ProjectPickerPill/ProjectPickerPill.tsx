import { Trans, useLingui } from "@lingui/react/macro";
import { recordingUnmaskProps } from "@superset/shared/posthog-privacy";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator,
} from "@superset/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { toast } from "@superset/ui/sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { FaGithub } from "react-icons/fa";
import { HiCheck, HiMiniPlus } from "react-icons/hi2";
import {
	LuBox,
	LuFolderInput,
	LuFolderPlus,
	LuTriangleAlert,
} from "react-icons/lu";
import { useNewWorkspacePage } from "renderer/hooks/useNewWorkspacePage";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useFolderFirstImport } from "renderer/routes/_authenticated/_dashboard/components/AddRepositoryModals/hooks/useFolderFirstImport";
import {
	FORM_PICKER_MENU_CLASS,
	FormPickerTrigger,
} from "renderer/routes/_authenticated/components/FormPickerTrigger";
import { ProjectThumbnail } from "renderer/routes/_authenticated/components/ProjectThumbnail";
import {
	useOpenEmptyProjectModal,
	useOpenNewProjectModal,
} from "renderer/stores/add-repository-modal";
import { PickerChevron } from "../../../components/PickerChevron";
import type {
	GitHubConnectionAction,
	GitHubRepositoryOption,
	ProjectOption,
} from "../../types";

interface ProjectPickerPillProps {
	selectedProject: ProjectOption | undefined;
	projects: ProjectOption[];
	/** True when "No project" (session) is the explicit selection. */
	isSessionSelected?: boolean;
	/** Null selects "No project" (session). */
	onSelectProject: (projectId: string | null) => void;
	/**
	 * Cloud only: repositories the GitHub App can see that aren't projects
	 * yet. Picking one selects it as a stand-in project.
	 */
	githubRepositories?: GitHubRepositoryOption[];
	githubConnection?: GitHubConnectionAction;
	/** Projects are still loading: show a placeholder, not "Select project". */
	isLoading?: boolean;
}

export function ProjectPickerPill({
	selectedProject,
	projects,
	isSessionSelected = false,
	onSelectProject,
	githubRepositories = [],
	githubConnection = null,
	isLoading = false,
}: ProjectPickerPillProps) {
	const { t } = useLingui();
	const isNewPage = useNewWorkspacePage();
	const [open, setOpen] = useState(false);
	const openEmptyProject = useOpenEmptyProjectModal();
	const openNewProject = useOpenNewProjectModal();
	const navigate = useNavigate();
	const openUrl = electronTrpc.external.openUrl.useMutation();

	const handleGitHubConnection = () => {
		setOpen(false);
		if (!githubConnection) return;
		if (githubConnection.kind === "configure")
			openUrl.mutate(githubConnection.url);
		else void navigate({ to: "/settings/integrations" });
	};
	const folderImport = useFolderFirstImport({
		onError: (message) => {
			toast.error(
				t({
					message: `Import failed: ${message}`,
				}),
			);
		},
		onMultipleProjects: ({ candidates }) => {
			toast.error(
				t({
					message: "Import failed",
				}),
				{
					description: t({
						message: `Multiple projects use this repository (${candidates.length}). Choose the project in settings to set it up on this device.`,
					}),
					action: {
						label: t({
							message: "Open Projects",
						}),
						onClick: () => navigate({ to: "/settings/projects" }),
					},
				},
			);
		},
	});

	const handleCreateNewProject = async () => {
		setOpen(false);
		const result = await openEmptyProject();
		if (result) onSelectProject(result.projectId);
	};

	const handleCloneProject = async () => {
		setOpen(false);
		const result = await openNewProject();
		if (result) onSelectProject(result.projectId);
	};

	const handleImportProject = async () => {
		setOpen(false);
		const result = await folderImport.start();
		if (result) {
			toast.success(
				t({
					message: "Project imported and selected.",
				}),
			);
			onSelectProject(result.projectId);
		}
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<FormPickerTrigger className="max-w-[140px]">
					{selectedProject && (
						<ProjectThumbnail
							projectName={selectedProject.name}
							iconUrl={selectedProject.iconUrl}
							className={isNewPage ? "size-3.5" : "size-4"}
						/>
					)}
					{isSessionSelected && !selectedProject && (
						<LuBox
							className={cn(
								"shrink-0 text-muted-foreground",
								isNewPage ? "size-3.5" : "size-4",
							)}
						/>
					)}
					<span className="truncate">
						{selectedProject?.name ??
							(isSessionSelected ? (
								t({ message: "No project" })
							) : isLoading ? (
								<span className="inline-block h-2.5 w-14 rounded-sm bg-muted-foreground/15 align-middle animate-pulse" />
							) : (
								t({ message: "Select project" })
							))}
					</span>
					<PickerChevron />
				</FormPickerTrigger>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className={`w-60 p-0 ${FORM_PICKER_MENU_CLASS}`}
				onWheel={(event) => event.stopPropagation()}
			>
				<Command>
					<CommandInput
						placeholder={t({
							message: "Search projects...",
						})}
					/>
					<CommandList className="max-h-[min(280px,var(--radix-popover-content-available-height))]">
						<CommandEmpty {...recordingUnmaskProps}>
							<Trans>No projects found.</Trans>
						</CommandEmpty>
						<CommandGroup>
							<CommandItem
								value="no-project-session"
								onSelect={() => {
									onSelectProject(null);
									setOpen(false);
								}}
							>
								<LuBox className="size-4 text-muted-foreground" />
								<span {...recordingUnmaskProps} className="flex-1 truncate">
									<Trans>No project</Trans>
								</span>
								<span
									{...recordingUnmaskProps}
									className="text-[10px] text-muted-foreground"
								>
									<Trans>Session</Trans>
								</span>
								{isSessionSelected && <HiCheck className="size-4 shrink-0" />}
							</CommandItem>
							{projects.map((project) => (
								<CommandItem
									key={project.id}
									value={project.name}
									onSelect={() => {
										onSelectProject(project.id);
										setOpen(false);
									}}
								>
									<ProjectThumbnail
										projectName={project.name}
										iconUrl={project.iconUrl}
									/>
									<span className="flex-1 truncate">{project.name}</span>
									{project.needsSetup === true && (
										<Tooltip>
											<TooltipTrigger asChild>
												<LuTriangleAlert className="size-3.5 shrink-0 text-amber-500" />
											</TooltipTrigger>
											<TooltipContent {...recordingUnmaskProps}>
												<Trans>Not set up on this host</Trans>
											</TooltipContent>
										</Tooltip>
									)}
									{project.id === selectedProject?.id && (
										<HiCheck className="size-4 shrink-0" />
									)}
								</CommandItem>
							))}
						</CommandGroup>
						{githubRepositories.length > 0 && (
							<CommandGroup
								heading={
									<span {...recordingUnmaskProps}>
										{t({ message: "From GitHub" })}
									</span>
								}
							>
								{githubRepositories.map((repository) => (
									<CommandItem
										key={repository.id}
										value={repository.fullName}
										onSelect={() => {
											onSelectProject(repository.id);
											setOpen(false);
										}}
									>
										<ProjectThumbnail
											projectName={repository.name}
											iconUrl={repository.iconUrl}
										/>
										<span className="flex-1 truncate">
											{repository.fullName}
										</span>
										{repository.id === selectedProject?.id && (
											<HiCheck className="size-4 shrink-0" />
										)}
									</CommandItem>
								))}
							</CommandGroup>
						)}
					</CommandList>
					<CommandSeparator alwaysRender />
					<CommandGroup {...recordingUnmaskProps} forceMount>
						<CommandItem forceMount onSelect={handleCreateNewProject}>
							<LuFolderPlus className="size-4" />
							<Trans>Create new project</Trans>
						</CommandItem>
						<CommandItem forceMount onSelect={handleCloneProject}>
							<HiMiniPlus className="size-4" />
							<Trans>Clone from URL</Trans>
						</CommandItem>
						<CommandItem forceMount onSelect={handleImportProject}>
							<LuFolderInput className="size-4" />
							<Trans>Open from folder</Trans>
						</CommandItem>
						{githubConnection && (
							<CommandItem forceMount onSelect={handleGitHubConnection}>
								<FaGithub className="size-4" />
								{githubConnection.kind === "configure" ? (
									<Trans>Configure GitHub App…</Trans>
								) : (
									<Trans>Connect GitHub…</Trans>
								)}
							</CommandItem>
						)}
					</CommandGroup>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
