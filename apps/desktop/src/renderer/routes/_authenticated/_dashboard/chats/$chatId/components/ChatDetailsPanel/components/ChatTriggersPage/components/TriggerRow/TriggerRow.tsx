import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { LuEllipsis, LuPause, LuPlay, LuTrash2, LuZap } from "react-icons/lu";
import {
	describeTrigger,
	triggerProvider,
} from "../../../../../../utils/describeTrigger";
import type { ChatTrigger } from "../../ChatTriggersPage";
import { TriggerRowButton } from "../TriggerRowButton";

interface TriggerRowProps {
	trigger: ChatTrigger;
	/** The Dev it wakes, where the chat has several. */
	devName: string | null;
	/** A change to it is on its way. */
	isBusy: boolean;
	onOpen: () => void;
	onPause: () => void;
	onResume: () => void;
	onRemove: () => void;
}

/** One trigger: its app and account, or its schedule in words, and how many events came in today. */
export function TriggerRow({
	trigger,
	devName,
	isBusy,
	onOpen,
	onPause,
	onResume,
	onRemove,
}: TriggerRowProps) {
	const { t, i18n } = useLingui();
	const { formatNumber } = useFormat();
	const { title, enabled, source, more, labels, today, canChange } = trigger;
	const provider = source && triggerProvider(source.kind);
	const count = formatNumber(today);
	const app =
		provider &&
		(typeof provider.label === "string"
			? provider.label
			: i18n._(provider.label));
	const from =
		source?.kind === "schedule"
			? [describeTrigger(source, labels)]
			: [app ?? source?.kind, source?.account];
	return (
		<li
			aria-label={title}
			className="flex items-center rounded-lg pr-2 hover:bg-fill-hover"
		>
			<TriggerRowButton
				icon={provider?.icon ?? LuZap}
				title={title}
				details={[
					devName,
					...from,
					more > 0 && t({ message: `+${more} more` }),
					enabled ? t({ message: `${count} today` }) : t({ message: "Paused" }),
				]}
				isMuted={!enabled}
				onOpen={onOpen}
			/>
			{canChange && (
				<DropdownMenu>
					<DropdownMenuTrigger
						disabled={isBusy}
						aria-label={t({ message: `Actions for ${title}` })}
						className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-selected hover:text-foreground disabled:opacity-50 data-[state=open]:bg-fill-selected data-[state=open]:text-foreground"
					>
						<LuEllipsis className="size-4" />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						{enabled ? (
							<DropdownMenuItem onSelect={onPause}>
								<LuPause className="size-4" />
								<Trans>Pause</Trans>
							</DropdownMenuItem>
						) : (
							<DropdownMenuItem onSelect={onResume}>
								<LuPlay className="size-4" />
								<Trans>Resume</Trans>
							</DropdownMenuItem>
						)}
						<DropdownMenuItem variant="destructive" onSelect={onRemove}>
							<LuTrash2 className="size-4" />
							<Trans>Remove</Trans>
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</li>
	);
}
