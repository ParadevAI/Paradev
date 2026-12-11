import { cn } from "@superset/ui/utils";
import {
	LuBox,
	LuCloud,
	LuCpu,
	LuLaptop,
	LuMonitor,
	LuServer,
} from "react-icons/lu";

export const HOST_ICONS = {
	cloud: LuCloud,
	monitor: LuMonitor,
	laptop: LuLaptop,
	server: LuServer,
	cpu: LuCpu,
	box: LuBox,
} as const;

export type HostIconName = keyof typeof HOST_ICONS | "prefix";

interface HostIconProps {
	icon: HostIconName;
	color?: string | null;
	hostName?: string;
	offline?: boolean;
	className?: string;
}

export function getHostPrefix(hostName: string) {
	return hostName
		.trim()
		.split(/\s+/u)
		.slice(0, 2)
		.map((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
		.join("")
		.toLocaleUpperCase();
}

export function HostIcon({
	icon,
	color,
	hostName = "",
	offline = false,
	className,
}: HostIconProps) {
	const Icon = icon === "prefix" ? null : HOST_ICONS[icon];
	const prefix = getHostPrefix(hostName);
	return (
		<span
			className={cn("relative inline-flex shrink-0", className)}
			style={{ color: color ?? undefined }}
		>
			{Icon ? (
				<Icon className="size-full" aria-hidden="true" />
			) : (
				<svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
					<rect
						x="2"
						y="2"
						width="20"
						height="20"
						rx="4"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
					/>
					<text
						x="12"
						y="12"
						textAnchor="middle"
						dominantBaseline="central"
						fill="currentColor"
						fontSize={prefix.length > 1 ? "9" : "12"}
						fontWeight="600"
					>
						{prefix}
					</text>
				</svg>
			)}
			{offline && (
				<svg
					aria-hidden="true"
					viewBox="0 0 24 24"
					className="absolute inset-0 size-full fill-none"
				>
					<path d="M3 3 21 21" className="stroke-background" strokeWidth="4" />
					<path
						d="M3 3 21 21"
						stroke="currentColor"
						strokeWidth="2"
						strokeLinecap="round"
					/>
				</svg>
			)}
		</span>
	);
}
