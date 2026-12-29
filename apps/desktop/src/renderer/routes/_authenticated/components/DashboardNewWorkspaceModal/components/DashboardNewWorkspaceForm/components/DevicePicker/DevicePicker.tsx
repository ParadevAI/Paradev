import { Trans, useLingui } from "@lingui/react/macro";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import {
	HiCheck,
	HiOutlineComputerDesktop,
	HiOutlineServer,
} from "react-icons/hi2";
import { LuLaptop } from "react-icons/lu";
import { useNewWorkspacePage } from "renderer/hooks/useNewWorkspacePage";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";
import {
	FORM_PICKER_MENU_CLASS,
	FormPickerTrigger,
} from "renderer/routes/_authenticated/components/FormPickerTrigger";
import { OnlineDot } from "renderer/routes/_authenticated/components/OnlineDot";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { PickerChevron } from "../PickerChevron";
import { CloudDeviceOption } from "./components/CloudDeviceOption";
import { useWorkspaceHostOptions } from "./hooks/useWorkspaceHostOptions";

interface DevicePickerProps {
	hostId: string | null;
	onSelectHostId: (hostId: string | null) => void;
	className?: string;
	/**
	 * Also show relay connectivity for the local device. Cloud-dispatched work
	 * (automations) goes through the relay, so "local" is not inherently online.
	 */
	showLocalOnlineState?: boolean;
	/**
	 * Disables opening via the Radix trigger itself. A button disabled only
	 * through an enclosing <fieldset> still receives pointerdown in Chrome —
	 * the event that opens a DropdownMenu.
	 */
	disabled?: boolean;
	/** False on surfaces that can only launch on a host. */
	offersCloud?: boolean;
	workspaceCloudAccess?:
		| "checking"
		| "locked"
		| "available"
		| "denied"
		| "error";
}

export function DevicePicker({
	hostId,
	onSelectHostId,
	className,
	showLocalOnlineState = false,
	disabled,
	offersCloud = true,
	workspaceCloudAccess,
}: DevicePickerProps) {
	const { t } = useLingui();
	const { machineId } = useLocalHostService();
	const isNewPage = useNewWorkspacePage();
	const { currentDeviceName, localHostIsOnline, otherHosts } =
		useWorkspaceHostOptions();
	const isLocal = hostId === null || hostId === machineId;
	const workspace = workspaceCloudAccess !== undefined;
	const LocalIcon = workspace ? LuLaptop : HiOutlineComputerDesktop;
	const localLabel = workspace
		? navigator.platform.toLowerCase().includes("mac")
			? t({ message: "This Mac" })
			: t({ message: "This device" })
		: t({ message: "Local Device" });
	const localTrigger = workspace
		? localLabel
		: (currentDeviceName ?? localLabel);
	const isCloud = hostId === CLOUD_HOST_ID;
	const SelectedIcon = isCloud
		? CloudGlyph
		: isLocal
			? LocalIcon
			: HiOutlineServer;
	const selectedLabel = isCloud
		? t({ message: "Cloud" })
		: isLocal
			? localTrigger
			: (otherHosts.find((host) => host.id === hostId)?.name ??
				t({ message: "Unknown Host" }));
	// For direct (local) use the app itself is the host, so it's tautologically
	// online and gets no indicator. Relay-dispatched contexts opt into showing
	// the local device's relay connectivity instead.
	const localOnline = showLocalOnlineState ? localHostIsOnline : null;
	const selectedOnline = isLocal
		? localOnline
		: isCloud
			? null
			: (otherHosts.find((host) => host.id === hostId)?.isOnline ?? false);

	const cloudOption = offersCloud && (
		<CloudDeviceOption
			workspace={workspace}
			locked={workspaceCloudAccess === "locked"}
			disabled={workspaceCloudAccess === "checking"}
			onSelect={() => onSelectHostId(CLOUD_HOST_ID)}
			selected={isCloud}
		/>
	);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild disabled={disabled}>
				<FormPickerTrigger
					className={cn("max-w-[140px]", className)}
					aria-label={t({
						message: `Device: ${selectedLabel}`,
					})}
					title={isLocal ? (currentDeviceName ?? selectedLabel) : selectedLabel}
				>
					<SelectedIcon
						className={isNewPage ? "size-3.5 shrink-0" : "size-4 shrink-0"}
					/>
					<span className="truncate">{selectedLabel}</span>
					{selectedOnline !== null && <OnlineDot online={selectedOnline} />}
					<PickerChevron />
				</FormPickerTrigger>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className={cn(workspace ? "w-52" : "w-72", FORM_PICKER_MENU_CLASS)}
			>
				{workspace && cloudOption}
				<DropdownMenuItem onSelect={() => onSelectHostId(machineId)}>
					<LocalIcon className="size-4" />
					<span className="flex-1">{localLabel}</span>
					{localOnline !== null && <OnlineDot online={localOnline} />}
					{isLocal && <HiCheck className="size-4" />}
				</DropdownMenuItem>
				{!workspace && cloudOption}
				{otherHosts.length > 0 && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuSub>
							<DropdownMenuSubTrigger>
								<HiOutlineServer className="size-4" />
								<Trans>Other Hosts</Trans>
							</DropdownMenuSubTrigger>
							<DropdownMenuSubContent
								className={cn("w-72", FORM_PICKER_MENU_CLASS)}
							>
								{otherHosts.map((host) => {
									const isSelected = hostId === host.id;

									return (
										<DropdownMenuItem
											key={host.id}
											onSelect={() => onSelectHostId(host.id)}
										>
											<HiOutlineServer className="size-4" />
											<span className="min-w-0 truncate">{host.name}</span>
											{host.isOnline && host.version && (
												<span
													className={cn(
														"ml-auto shrink-0 font-mono text-[10px] tabular-nums",
														host.versionState === "incompatible"
															? "text-destructive"
															: host.versionState === "behind"
																? "text-amber-600 dark:text-amber-400"
																: "text-muted-foreground/60",
													)}
												>
													{host.versionState === "incompatible"
														? t({ message: "needs update" })
														: host.versionState === "behind"
															? t({ message: `${host.version} · behind` })
															: host.version}
												</span>
											)}
											<OnlineDot online={host.isOnline} />
											{isSelected && (
												<HiCheck className="ml-auto size-4 shrink-0" />
											)}
										</DropdownMenuItem>
									);
								})}
							</DropdownMenuSubContent>
						</DropdownMenuSub>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
