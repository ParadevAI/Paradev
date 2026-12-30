import { useLingui } from "@lingui/react/macro";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import type { ComponentProps, ReactElement } from "react";
import { EventList, type EventListProps } from "./components/EventList";

interface EventListPopoverProps extends EventListProps {
	children: ReactElement;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	align?: ComponentProps<typeof PopoverContent>["align"];
}

export function EventListPopover({
	children,
	open,
	onOpenChange,
	align,
	onTalk,
	onOpenThread,
	...list
}: EventListPopoverProps) {
	const { t } = useLingui();
	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<PopoverTrigger asChild>{children}</PopoverTrigger>
			<PopoverContent
				aria-label={t({ message: "Events" })}
				align={align}
				collisionPadding={12}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					(event.currentTarget as HTMLElement).focus({ preventScroll: true });
				}}
				className="max-h-(--radix-popover-content-available-height) w-[380px] overflow-y-auto p-1.5"
			>
				<EventList
					{...list}
					onTalk={(message) => {
						onOpenChange(false);
						onTalk(message);
					}}
					onOpenThread={
						onOpenThread &&
						((target) => {
							onOpenChange(false);
							onOpenThread(target);
						})
					}
				/>
			</PopoverContent>
		</Popover>
	);
}
