import type { IconType } from "react-icons";

interface IconButtonProps {
	icon: IconType;
	tone?: "default" | "faint" | "active";
}

const TONES = {
	default: "text-muted-foreground",
	faint: "text-foreground/40",
	active: "bg-foreground/10 text-foreground",
} as const;

export function IconButton({ icon: Icon, tone = "default" }: IconButtonProps) {
	return (
		<span
			className={`flex size-7 shrink-0 items-center justify-center rounded-md ${TONES[tone]}`}
		>
			<Icon className="size-4" />
		</span>
	);
}
