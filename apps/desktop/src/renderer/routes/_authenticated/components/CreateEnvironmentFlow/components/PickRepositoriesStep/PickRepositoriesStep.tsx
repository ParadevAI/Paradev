import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandList,
} from "@superset/ui/command";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { toast } from "@superset/ui/sonner";
import { type ReactNode, useMemo, useState } from "react";
import { HiOutlineInformationCircle } from "react-icons/hi2";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { CreateActions } from "./components/CreateActions";
import { RepositoryOption } from "./components/RepositoryOption";
import { RepositorySource } from "./components/RepositorySource";
import type { GitHubInstallationOption, PickedRepository } from "./types";

interface PickRepositoriesStepProps {
	organizationId: string;
	installation: GitHubInstallationOption | null;
	isStarting: boolean;
	reachedLimit?: number | null;
	limitOffer?: ReactNode;
	onManageEnvironments: () => void;
	onUpgrade: () => void;
	/** The primary repository comes first. */
	onSetUp: (repositories: ReadonlyArray<PickedRepository>) => void;
	/** The primary repository comes first. */
	onSave: (repositories: ReadonlyArray<PickedRepository>) => void;
	onCancel: () => void;
}

export function PickRepositoriesStep({
	organizationId,
	installation,
	isStarting,
	reachedLimit = null,
	limitOffer,
	onManageEnvironments,
	onUpgrade,
	onSetUp,
	onSave,
	onCancel,
}: PickRepositoriesStepProps) {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();
	const repositories = cloudTrpc.integration.github.listRepositories.useQuery(
		{ organizationId },
		{ refetchOnWindowFocus: "always" },
	);
	const resync = cloudTrpc.integration.github.triggerSync.useMutation({
		onSuccess: async () => {
			await utils.integration.github.listRepositories.invalidate();
			toast.success(t({ message: "Repositories refreshed" }));
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const [selectedIds, setSelectedIds] = useState<string[]>([]);

	// Picked repositories lead, in the order picked, so the primary stays in view.
	const shown = useMemo(() => {
		const all = repositories.data ?? [];
		const picked = selectedIds
			.map((id) => all.find((repository) => repository.id === id))
			.filter((repository) => repository !== undefined);
		return [
			...picked,
			...all.filter((repository) => !selectedIds.includes(repository.id)),
		];
	}, [repositories.data, selectedIds]);
	const selected = shown.filter((repository) =>
		selectedIds.includes(repository.id),
	);
	const hasSeveral = selected.length > 1;
	const isShortList =
		repositories.data !== undefined && repositories.data.length <= 1;
	const toggle = (id: string) =>
		setSelectedIds((ids) =>
			ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
		);
	const makePrimary = (id: string) =>
		setSelectedIds((ids) => [id, ...ids.filter((other) => other !== id)]);

	return (
		<>
			<DialogHeader className="px-5 pt-5 pb-4 text-left">
				<DialogTitle className="text-base leading-tight">
					<Trans>New cloud environment</Trans>
				</DialogTitle>
				<DialogDescription className="text-sm leading-snug">
					<Trans>
						Pick repositories. An agent then gets them installed and running in
						the cloud.
					</Trans>
				</DialogDescription>
			</DialogHeader>
			<div className="flex flex-col gap-2 px-5 pb-4">
				{installation && (
					<RepositorySource
						count={repositories.data ? repositories.data.length : null}
						installation={installation}
						isRefreshing={resync.isPending}
						onRefresh={() => resync.mutate({ organizationId })}
					/>
				)}
				<div className="overflow-hidden rounded-md border">
					<Command>
						<CommandInput
							placeholder={t({ message: "Search repositories..." })}
						/>
						<CommandList className={isShortList ? "h-24" : "h-44"}>
							<CommandEmpty className="px-3 py-6 text-center text-xs text-muted-foreground">
								{repositories.isLoading ? (
									<Trans>Loading repositories...</Trans>
								) : (
									<Trans>No repositories found.</Trans>
								)}
							</CommandEmpty>
							<CommandGroup>
								{shown.map((repository) => {
									const position = selectedIds.indexOf(repository.id);
									return (
										<RepositoryOption
											checked={position >= 0}
											fullName={repository.fullName}
											key={repository.id}
											mark={
												!hasSeveral || position < 0
													? null
													: position === 0
														? "primary"
														: "makePrimary"
											}
											onMakePrimary={() => makePrimary(repository.id)}
											onToggle={() => toggle(repository.id)}
										/>
									);
								})}
							</CommandGroup>
						</CommandList>
					</Command>
				</div>
				{limitOffer}
			</div>
			<DialogFooter className="items-center border-t border-border/70 bg-muted/20 px-5 py-3">
				<span className="flex flex-1 items-center gap-1.5 text-xs text-muted-foreground">
					{reachedLimit !== null || selected.length === 0 ? (
						<>
							<HiOutlineInformationCircle className="size-3.5 shrink-0" />
							{reachedLimit === 0 ? (
								<Trans>Not included in your plan</Trans>
							) : reachedLimit !== null ? (
								<Plural
									value={reachedLimit}
									one="Limit of # environment reached"
									other="Limit of # environments reached"
								/>
							) : (
								<Trans>Select at least one repository</Trans>
							)}
						</>
					) : (
						<Trans>{selected.length} selected</Trans>
					)}
				</span>
				<Button onClick={onCancel} size="sm" variant="ghost">
					<Trans>Cancel</Trans>
				</Button>
				{reachedLimit === 0 ? (
					<Button onClick={onUpgrade} size="sm">
						<Trans>Upgrade</Trans>
					</Button>
				) : reachedLimit !== null ? (
					<Button onClick={onManageEnvironments} size="sm">
						<Trans>Manage environments</Trans>
					</Button>
				) : (
					<CreateActions
						disabled={selected.length === 0}
						isStarting={isStarting}
						onSave={() => onSave(selected)}
						onSetUp={() => onSetUp(selected)}
					/>
				)}
			</DialogFooter>
		</>
	);
}
