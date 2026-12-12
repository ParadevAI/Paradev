import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	HOST_ICON_NAMES,
	type HostIconName,
	isHostIconName,
} from "@superset/shared/host-appearance";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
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
		cloud: t({ message: "Cloud" }),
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
		<section className="space-y-3">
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
			<div className="flex flex-wrap items-center gap-1">
				{HOST_ICON_NAMES.map((name) => (
					<button
						key={name}
						type="button"
						title={iconLabels[name]}
						aria-label={iconLabels[name]}
						aria-pressed={name === selectedIcon}
						disabled={!canEdit}
						onClick={() =>
							save({ icon: name === "monitor" ? null : name, color })
						}
						className={cn(
							"flex size-8 items-center justify-center rounded-md text-muted-foreground",
							"hover:bg-accent hover:text-accent-foreground",
							"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
							"disabled:cursor-not-allowed disabled:opacity-50",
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
			<ColorSelector
				includeDefault
				selectedColor={color}
				disabled={!canEdit}
				onSelectColor={(value) =>
					save({
						icon: isHostIconName(icon) ? icon : null,
						color: value === PROJECT_COLOR_DEFAULT ? null : value,
					})
				}
			/>
		</section>
	);
}
