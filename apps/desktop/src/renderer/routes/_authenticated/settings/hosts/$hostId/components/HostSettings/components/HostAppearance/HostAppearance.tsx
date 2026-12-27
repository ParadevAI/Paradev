import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	HOST_ICON_NAMES,
	type HostIconName,
	isHostIconName,
} from "@superset/shared/host-appearance";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { LuChevronDown } from "react-icons/lu";
import { ColorSelector } from "renderer/components/ColorSelector";
import { HostIcon } from "renderer/components/HostIcon";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";
import { PROJECT_COLOR_DEFAULT } from "shared/constants/project-colors";

interface HostAppearanceProps {
	organizationId: string;
	machineId: string;
	hostName: string;
	icon: string | null;
	color: string | null;
	canEdit: boolean;
}

export function HostAppearance({
	organizationId,
	machineId,
	hostName,
	icon,
	color,
	canEdit,
}: HostAppearanceProps) {
	const { t } = useLingui();
	const searchQuery = useSettingsSearchQuery();
	const utils = cloudTrpc.useUtils();
	const selectedIcon: HostIconName = isHostIconName(icon) ? icon : "monitor";
	const iconLabels: Record<HostIconName, string> = {
		monitor: t({ message: "Monitor" }),
		laptop: t({ message: "Laptop" }),
		server: t({ message: "Server" }),
		cpu: t({ message: "CPU" }),
		box: t({ message: "Box" }),
		prefix: t({ message: "Initials" }),
	};

	const setAppearance = cloudTrpc.host.setAppearance.useMutation({
		onMutate: async (next) => {
			await utils.host.roster.cancel({ organizationId });
			const previous = utils.host.roster.getData({ organizationId });
			utils.host.roster.setData({ organizationId }, (rows) =>
				rows?.map((row) =>
					row.machineId === next.machineId
						? { ...row, icon: next.icon, color: next.color }
						: row,
				),
			);
			return { previous };
		},
		onError: (error, _next, context) => {
			utils.host.roster.setData({ organizationId }, context?.previous);
			toast.error(
				errorMessage(error, t({ message: "Failed to update setting" })),
			);
		},
		onSettled: () => utils.host.roster.invalidate(),
	});
	const save = (next: { icon: HostIconName | null; color: string | null }) =>
		setAppearance.mutate({ organizationId, machineId, ...next });

	return (
		<section className="flex items-start justify-between gap-6">
			<div>
				<h3 className="text-sm font-medium">
					<HighlightText
						text={t({ message: "Host appearance" })}
						query={searchQuery}
					/>
				</h3>
				<p className="mt-0.5 text-sm text-muted-foreground">
					<Trans>Choose how this host appears in the sidebar.</Trans>
				</p>
			</div>
			<Popover>
				<PopoverTrigger asChild>
					<Button
						variant="outline"
						className="gap-2"
						disabled={!canEdit}
						aria-label={t({ message: "Host appearance" })}
					>
						<HostIcon
							icon={selectedIcon}
							color={color}
							hostName={hostName}
							className="size-4"
						/>
						{iconLabels[selectedIcon]}
						<LuChevronDown className="size-3.5 opacity-60" />
					</Button>
				</PopoverTrigger>
				<PopoverContent align="end" className="w-66 space-y-3">
					<div>
						<p className="mb-1.5 text-xs font-medium text-muted-foreground">
							<Trans>Icon</Trans>
						</p>
						<div className="grid grid-cols-6 gap-1">
							{HOST_ICON_NAMES.map((name) => (
								<button
									key={name}
									type="button"
									title={iconLabels[name]}
									aria-label={iconLabels[name]}
									aria-pressed={name === selectedIcon}
									disabled={!canEdit || setAppearance.isPending}
									onClick={() =>
										save({ icon: name === "monitor" ? null : name, color })
									}
									className={cn(
										"flex size-8 items-center justify-center rounded-md text-muted-foreground",
										"hover:bg-accent hover:text-accent-foreground",
										"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
										name === selectedIcon && "bg-accent text-accent-foreground",
									)}
								>
									<HostIcon
										icon={name}
										color={color}
										hostName={hostName}
										className="size-4"
									/>
								</button>
							))}
						</div>
					</div>
					<div>
						<p className="mb-1.5 text-xs font-medium text-muted-foreground">
							<Trans>Color</Trans>
						</p>
						<ColorSelector
							includeDefault
							disabled={!canEdit || setAppearance.isPending}
							selectedColor={color}
							onSelectColor={(value) =>
								save({
									icon: isHostIconName(icon) ? icon : null,
									color: value === PROJECT_COLOR_DEFAULT ? null : value,
								})
							}
						/>
					</div>
				</PopoverContent>
			</Popover>
		</section>
	);
}
