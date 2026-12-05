import type { ReactNode } from "react";
import { Avatar } from "../../../../atoms/Avatar";
import { cn } from "../../../../lib/utils";

export function Person({
	name,
	image,
	description,
	className,
}: {
	name: string;
	image: string | null;
	description?: ReactNode;
	className?: string;
}) {
	return (
		<span
			title={name}
			className={cn(
				"inline-flex min-w-0 max-w-full items-center gap-2",
				className,
			)}
		>
			<Avatar size="sm" fullName={name} image={image} className="shrink-0" />
			<span className="flex min-w-0 flex-col">
				<span className="truncate">{name}</span>
				{description}
			</span>
		</span>
	);
}
