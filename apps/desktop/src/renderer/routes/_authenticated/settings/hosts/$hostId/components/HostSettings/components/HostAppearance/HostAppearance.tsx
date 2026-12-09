import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { TRPCClientError } from "@trpc/client";
import { LuChevronDown } from "react-icons/lu";
import {
	HOST_ICONS,
	HostIcon,
	type HostIconName,
} from "renderer/components/HostIcon";
import {
	useHostAppearance,
	useSetHostAppearance,
} from "renderer/hooks/host-service/useHostAppearance";

const COLORS = [
	"#a1a1aa",
	"#f87171",
	"#fb923c",
	"#facc15",
	"#4ade80",
	"#38bdf8",
	"#a78bfa",
	"#f472b6",
];

export function HostAppearance({
	hostId,
	hostName,
	isOnline,
	canEdit,
}: {
	hostId: string;
	hostName: string;
	isOnline: boolean;
	canEdit: boolean;
}) {
	const { t } = useLingui();
	const iconNames: Record<HostIconName, string> = {
		cloud: t({ message: "Cloud" }),
		monitor: t({ message: "Monitor" }),
		laptop: t({ message: "Laptop" }),
		server: t({ message: "Server" }),
		cpu: t({ message: "CPU" }),
		box: t({ message: "Box" }),
		prefix: t({ message: "Prefix" }),
	};
	const colorNames: Record<string, string> = {
		"#a1a1aa": t({ message: "Grey" }),
		"#f87171": t({ message: "Red" }),
		"#fb923c": t({ message: "Orange" }),
		"#facc15": t({ message: "Yellow" }),
		"#4ade80": t({ message: "Green" }),
		"#38bdf8": t({ message: "Blue" }),
		"#a78bfa": t({ message: "Purple" }),
		"#f472b6": t({ message: "Pink" }),
	};
	const query = useHostAppearance(hostId, isOnline);
	const mutation = useSetHostAppearance(hostId);
	const appearance = query.data ?? {
		icon: "monitor" as const,
		color: COLORS[0],
	};
	const disabled =
		!canEdit ||
		!isOnline ||
		query.isPending ||
		query.isError ||
		mutation.isPending;
	return (
		<section className="space-y-3">
			<div>
				<h3 className="text-sm font-medium">
					<Trans>Host appearance</Trans>
				</h3>
				<p className="mt-0.5 text-sm text-muted-foreground">
					<Trans>Choose how this host appears in the sidebar.</Trans>
				</p>
				{query.isError && isOnline && (
					<p className="mt-0.5 text-sm text-muted-foreground">
						{query.error instanceof TRPCClientError &&
						query.error.data?.code === "NOT_FOUND" ? (
							<Trans>Update the host service to change its appearance.</Trans>
						) : (
							<Trans>Host unavailable</Trans>
						)}
					</p>
				)}
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant="outline"
							className="min-w-32 justify-between gap-3"
							disabled={disabled}
							aria-label={t({ message: "Host icon" })}
						>
							<HostIcon
								icon={appearance.icon}
								hostName={hostName}
								color={appearance.color}
								offline={!isOnline}
								className="size-4"
							/>
							<span>{iconNames[appearance.icon]}</span>
							<LuChevronDown className="size-3.5 opacity-60" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start">
						<DropdownMenuRadioGroup
							value={appearance.icon}
							onValueChange={(icon) =>
								mutation.mutate({ ...appearance, icon: icon as HostIconName })
							}
						>
							{([...Object.keys(HOST_ICONS), "prefix"] as HostIconName[]).map(
								(icon) => (
									<DropdownMenuRadioItem
										key={icon}
										value={icon}
										className="gap-2"
									>
										<HostIcon
											icon={icon}
											hostName={hostName}
											color={appearance.color}
											className="size-4"
										/>
										{iconNames[icon]}
									</DropdownMenuRadioItem>
								),
							)}
						</DropdownMenuRadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant="outline"
							className="min-w-32 justify-between gap-3"
							disabled={disabled}
							aria-label={t({ message: "Host icon colour" })}
						>
							<span
								className="size-4 rounded-full"
								style={{ backgroundColor: appearance.color }}
							/>
							{colorNames[appearance.color.toLowerCase()] ?? appearance.color}
							<LuChevronDown className="size-3.5 opacity-60" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start">
						<DropdownMenuRadioGroup
							value={appearance.color.toLowerCase()}
							onValueChange={(color) =>
								mutation.mutate({ ...appearance, color })
							}
						>
							{COLORS.map((color) => (
								<DropdownMenuRadioItem
									key={color}
									value={color}
									className="gap-2"
								>
									<span
										className="size-4 rounded-full"
										style={{ backgroundColor: color }}
									/>
									{colorNames[color]}
								</DropdownMenuRadioItem>
							))}
						</DropdownMenuRadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</section>
	);
}
