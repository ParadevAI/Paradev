import { Trans, useLingui } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { errorMessage } from "@superset/i18n/errors";
import type { RouterOutputs } from "@superset/trpc";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { useState } from "react";
import { LuLoaderCircle, LuZap } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { AutomationRow } from "./components/AutomationRow";
import { DeleteAutomationDialog } from "./components/DeleteAutomationDialog";

export type ChatAutomation =
	RouterOutputs["chats"]["devAutomations"]["listForChat"][number];

interface ChatTriggersPageProps {
	/** Undefined until it loads. */
	automations: ChatAutomation[] | undefined;
	hasLoadError: boolean;
	onReload: () => void;
	devs: Dev[];
	meId: string;
	/** Each row says whose automation it is. */
	named: boolean;
	/** The Dev a person asks for one here, when there is one. */
	devName: string | null;
	now: Date;
}

/**
 * What wakes the chat's Devs on its own. There is no way to add one here: a
 * person asks a Dev in the chat. A Dev's owner can pause, resume and delete.
 */
export function ChatTriggersPage({
	automations,
	hasLoadError,
	onReload,
	devs,
	meId,
	named,
	devName,
	now,
}: ChatTriggersPageProps) {
	const { t } = useLingui();
	const [deleting, setDeleting] = useState<ChatAutomation | null>(null);
	const settled = {
		onSettled: onReload,
		onError: (error: unknown) => {
			toast.error(
				errorMessage(error, t({ message: "Couldn't change the automation" })),
			);
		},
	};
	const pause = cloudTrpc.chats.devAutomations.pause.useMutation(settled);
	const resume = cloudTrpc.chats.devAutomations.resume.useMutation(settled);
	const remove = cloudTrpc.chats.devAutomations.delete.useMutation(settled);
	const busyId = [pause, resume, remove].find((change) => change.isPending)
		?.variables?.id;

	if (!automations) {
		return hasLoadError ? (
			<div className="flex flex-col items-center gap-3 px-6 pt-10 text-center">
				<p className="text-muted-foreground text-sm">
					<Trans>Couldn't load the automations.</Trans>
				</p>
				<Button variant="outline" size="sm" onClick={onReload}>
					<Trans>Try again</Trans>
				</Button>
			</div>
		) : (
			<div className="flex justify-center py-6 text-muted-foreground">
				<SpinningIcon icon={LuLoaderCircle} className="size-5 animate-spin" />
			</div>
		);
	}
	if (automations.length === 0) {
		return (
			<div className="flex flex-col items-center gap-2 px-6 pt-10 text-center">
				<LuZap className="size-6 text-muted-foreground" />
				<p className="font-medium text-sm">
					<Trans>No triggers yet</Trans>
				</p>
				<p className="text-muted-foreground text-xs">
					{devName ? (
						<Trans>
							Ask {devName} in the chat to watch a Slack channel or to do
							something every morning, and it shows here.
						</Trans>
					) : (
						<Trans>
							Ask a Dev in the chat to watch a Slack channel or to do something
							every morning, and it shows here.
						</Trans>
					)}
				</p>
			</div>
		);
	}
	return (
		<>
			<ul className="flex flex-col gap-1 px-2 pb-6">
				{automations.map((automation) => (
					<AutomationRow
						key={automation.id}
						automation={automation}
						dev={devs.find((dev) => dev.id === automation.devId)}
						meId={meId}
						named={named}
						now={now}
						isBusy={automation.id === busyId}
						onPause={() => pause.mutate({ id: automation.id })}
						onResume={() => resume.mutate({ id: automation.id })}
						onDelete={() => setDeleting(automation)}
					/>
				))}
			</ul>
			<DeleteAutomationDialog
				name={deleting?.name ?? null}
				onCancel={() => setDeleting(null)}
				onConfirm={() => {
					if (deleting) remove.mutate({ id: deleting.id });
					setDeleting(null);
				}}
			/>
		</>
	);
}
