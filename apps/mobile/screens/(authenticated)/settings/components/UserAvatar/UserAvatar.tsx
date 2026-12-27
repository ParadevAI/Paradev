import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { initials } from "./utils/initials";

export function UserAvatar({
	name,
	image,
	className,
	textClassName,
}: {
	name: string;
	image?: string | null;
	className?: string;
	textClassName?: string;
}) {
	return (
		<Avatar alt={name} className={cn("size-9", className)}>
			{image ? <AvatarImage source={{ uri: image }} /> : null}
			<AvatarFallback>
				<Text className={cn("text-xs", textClassName)}>{initials(name)}</Text>
			</AvatarFallback>
		</Avatar>
	);
}
