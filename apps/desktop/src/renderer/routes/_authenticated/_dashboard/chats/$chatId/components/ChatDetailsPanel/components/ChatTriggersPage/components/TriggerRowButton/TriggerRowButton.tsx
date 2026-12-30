import type { Dev } from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import type { IconType } from "react-icons";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";

interface TriggerRowButtonProps {
	icon: IconType;
	title: string;
	facts: (string | null | false)[];
	dev?: Dev;
	isMuted?: boolean;
	onOpen: () => void;
}

export function TriggerRowButton({
	icon: Icon,
	title,
	facts,
	dev,
	isMuted = false,
	onOpen,
}: TriggerRowButtonProps) {
	const shown = facts.filter((fact): fact is string => !!fact);
	return (
		<button
			type="button"
			onClick={onOpen}
			className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<Icon
				aria-hidden="true"
				className={cn(
					"mt-0.5 size-4 shrink-0 text-muted-foreground",
					isMuted && "opacity-60",
				)}
			/>
			<span className="flex min-w-0 flex-1 flex-col">
				<span
					title={title}
					className={cn("truncate text-sm", isMuted && "text-muted-foreground")}
				>
					{title}
				</span>
				<span className="flex min-w-0 items-center gap-2.5 text-muted-foreground text-xs">
					{shown.map((fact, index) => (
						<span
							key={fact}
							title={fact}
							className={index === shown.length - 1 ? "truncate" : "shrink-0"}
						>
							{fact}
						</span>
					))}
					{dev && (
						<span className="flex max-w-32 shrink-0 items-center gap-1">
							<DevFace devId={dev.id} size={14} />
							<span className="truncate">{dev.name}</span>
						</span>
					)}
				</span>
			</span>
		</button>
	);
}
