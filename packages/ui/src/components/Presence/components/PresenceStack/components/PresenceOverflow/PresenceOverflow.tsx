"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import type { PresenceVisitor } from "@superset/shared/page-presence";
import { AvatarStack } from "@superset/ui/atoms/AvatarStack";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";

interface PresenceOverflowProps {
	people: PresenceVisitor[];
	label: string;
	ariaLabel: string;
	now: Date;
	onOpenPerson?: (userId: string) => void;
}

export function PresenceOverflow({
	people,
	label,
	ariaLabel,
	now,
	onOpenPerson,
}: PresenceOverflowProps) {
	const { t } = useLingui();
	const { formatCompactRelativeTime } = useFormat();
	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					className="text-[10px] tabular-nums text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline focus-visible:outline-none"
				>
					{label}
					<span className="sr-only"> {ariaLabel}</span>
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className="w-60 p-1"
				aria-label={t({ message: "People" })}
			>
				{people.map((person) => {
					const active = person.active;
					const lastSeen = formatCompactRelativeTime(
						new Date(person.lastSeenAt),
						now,
					);
					return (
						<button
							key={person.userId}
							type="button"
							onClick={() => onOpenPerson?.(person.userId)}
							className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-xs hover:bg-fill-hover"
						>
							<AvatarStack
								people={[
									{
										id: person.userId,
										name: person.name,
										image: person.image,
										isActive: active,
									},
								]}
								size={20}
								decorative
							/>
							<span className="min-w-0 flex-1 truncate">{person.name}</span>
							<span className="shrink-0 text-[11px] text-muted-foreground">
								{active ? (
									<Trans context="presence">Active</Trans>
								) : (
									t({ message: `Last seen ${lastSeen}` })
								)}
							</span>
						</button>
					);
				})}
			</PopoverContent>
		</Popover>
	);
}
