import type { HostIconName } from "@superset/shared/host-appearance";
import { cn } from "@superset/ui/utils";
import type { IconType } from "react-icons";
import {
	LuBox,
	LuCloud,
	LuCpu,
	LuLaptop,
	LuMonitor,
	LuServer,
} from "react-icons/lu";

const HOST_GLYPHS: Record<Exclude<HostIconName, "prefix">, IconType> = {
	monitor: LuMonitor,
	laptop: LuLaptop,
	server: LuServer,
	cloud: LuCloud,
	cpu: LuCpu,
	box: LuBox,
};

interface HostIconProps {
	/** Null draws the default monitor. */
	icon: HostIconName | null;
	/** A `#rrggbb` hex. Null inherits the text color. */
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
	const prefix = icon === "prefix" ? getHostPrefix(hostName) : "";
	const Glyph = HOST_GLYPHS[icon === "prefix" || !icon ? "monitor" : icon];
	return (
		<span
			className={cn("relative inline-flex shrink-0", className)}
			style={{ color: color ?? undefined }}
		>
			{prefix ? (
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
			) : (
				<Glyph className="size-full" aria-hidden="true" />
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
