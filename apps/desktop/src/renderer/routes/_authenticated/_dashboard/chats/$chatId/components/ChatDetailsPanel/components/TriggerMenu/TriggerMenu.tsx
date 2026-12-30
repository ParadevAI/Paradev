import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { LuEllipsis, LuPause, LuPlay, LuTrash2 } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import type { ChatTrigger } from "../../types";
import { RemoveTriggerDialog } from "./components/RemoveTriggerDialog";

interface TriggerMenuProps {
	trigger: ChatTrigger;
	onSettled: () => void;
	className?: string;
}

export function TriggerMenu({
	trigger: { id, title, enabled },
	onSettled,
	className,
}: TriggerMenuProps) {
	const { t } = useLingui();
	const [isRemoving, setRemoving] = useState(false);
	const settled = {
		onSettled,
		onError: (error: unknown) => {
			toast.error(
				errorMessage(error, t({ message: "Couldn't change the trigger" })),
			);
		},
	};
	const pause = cloudTrpc.chats.devAutomations.pause.useMutation(settled);
	const resume = cloudTrpc.chats.devAutomations.resume.useMutation(settled);
	const remove = cloudTrpc.chats.devAutomations.delete.useMutation(settled);
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					disabled={pause.isPending || resume.isPending || remove.isPending}
					aria-label={t({ message: `Actions for ${title}` })}
					className={cn(
						"flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground disabled:opacity-50 data-[state=open]:bg-fill-selected data-[state=open]:text-foreground",
						className,
					)}
				>
					<LuEllipsis className="size-4" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					{enabled ? (
						<DropdownMenuItem onSelect={() => pause.mutate({ id })}>
							<LuPause className="size-4" />
							<Trans>Pause</Trans>
						</DropdownMenuItem>
					) : (
						<DropdownMenuItem onSelect={() => resume.mutate({ id })}>
							<LuPlay className="size-4" />
							<Trans>Resume</Trans>
						</DropdownMenuItem>
					)}
					<DropdownMenuItem
						variant="destructive"
						onSelect={() => setRemoving(true)}
					>
						<LuTrash2 className="size-4" />
						<Trans>Remove</Trans>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<RemoveTriggerDialog
				name={isRemoving ? title : null}
				onCancel={() => setRemoving(false)}
				onConfirm={() => {
					remove.mutate({ id });
					setRemoving(false);
				}}
			/>
		</>
	);
}
