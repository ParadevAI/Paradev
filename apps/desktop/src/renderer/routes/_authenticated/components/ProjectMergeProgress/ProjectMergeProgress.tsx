import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { toast } from "@superset/ui/sonner";
import { useCallback, useEffect, useRef, useState } from "react";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { runProjectMerge } from "renderer/lib/project-merge/project-merge";
import { useProjectMergeStore } from "renderer/stores/project-merge";

export function ProjectMergeProgress() {
	const { t } = useLingui();
	const pending = useProjectMergeStore((state) => state.pending);
	const setPending = useProjectMergeStore((state) => state.setPending);
	const organizationId = useActiveOrganizationId();
	const { hostResults, isReady } = useHostProjects();
	const open = useProjectMergeStore((state) => state.open);
	const setOpen = useProjectMergeStore((state) => state.setOpen);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const attempted = useRef<string | null>(null);
	const run = useCallback(async () => {
		if (!pending || pending.organizationId !== organizationId) return;
		setWorking(true);
		setError(null);
		try {
			await runProjectMerge(pending, hostResults, (oldIds) =>
				setPending({ ...pending, oldIds, started: true }),
			);
			setPending(null);
			setOpen(false);
			toast.success(t({ message: "Projects merged." }));
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setWorking(false);
		}
	}, [pending, organizationId, hostResults, setPending, setOpen, t]);
	useEffect(() => {
		if (!pending) {
			attempted.current = null;
			return;
		}
		if (pending.organizationId !== organizationId || !isReady) return;
		const key = `${pending.organizationId}:${pending.sourceId}:${pending.targetId}`;
		if (attempted.current === key) return;
		attempted.current = key;
		setOpen(true);
		void run();
	}, [pending, organizationId, isReady, run, setOpen]);
	if (!pending || pending.organizationId !== organizationId) return null;
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!working) setOpen(next);
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						<Trans>Merge projects</Trans>
					</DialogTitle>
					<DialogDescription>
						{working ? (
							<Trans>Moving project references across your devices…</Trans>
						) : error ? (
							<Trans>
								The merge did not finish. Reconnect the affected devices and try
								again.
							</Trans>
						) : (
							<Trans>Resume the pending project merge.</Trans>
						)}
					</DialogDescription>
				</DialogHeader>
				{error && (
					<p className="text-sm text-destructive break-words">{error}</p>
				)}
				<DialogFooter>
					{!working && !pending.started && (
						<Button
							variant="ghost"
							onClick={() => {
								setPending(null);
								setOpen(false);
							}}
						>
							<Trans>Cancel</Trans>
						</Button>
					)}
					{!working && (
						<Button onClick={() => void run()}>
							<Trans>Retry</Trans>
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
