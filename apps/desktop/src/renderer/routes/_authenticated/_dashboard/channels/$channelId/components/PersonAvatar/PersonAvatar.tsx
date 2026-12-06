import { Avatar, type AvatarProps } from "@superset/ui/atoms/Avatar";
import { cn } from "@superset/ui/utils";

interface PersonAvatarProps {
	name: string;
	image: string | null;
	size?: AvatarProps["size"];
	alt?: string;
	className?: string;
}

/** A person's picture in Slack's shape: a square with rounded corners at every size. */
export function PersonAvatar({
	name,
	image,
	size = "md",
	alt,
	className,
}: PersonAvatarProps) {
	return (
		<Avatar
			size={size}
			fullName={name}
			image={image}
			alt={alt}
			className={cn("rounded-[22%] *:rounded-[22%]", className)}
		/>
	);
}
