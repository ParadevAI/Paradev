import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { Skeleton } from "@superset/ui/skeleton";
import { HiOutlineArrowTopRightOnSquare } from "react-icons/hi2";

interface IntegrationRowProps {
	name: React.ReactNode;
	description: string;
	icon: React.ReactNode;
	isConnected: boolean;
	connectedOrgName?: string | null;
	isLoading?: boolean;
	showProBadge?: boolean;
	onManage: () => void;
}

export function IntegrationRow({
	name,
	description,
	icon,
	isConnected,
	connectedOrgName,
	isLoading,
	showProBadge = false,
	onManage,
}: IntegrationRowProps) {
	const status = isLoading ? (
		<Skeleton className="h-4 w-24" />
	) : (
		<div className="flex min-w-0 items-center gap-1.5">
			<span
				className={
					isConnected
						? "size-2 shrink-0 rounded-full bg-green-500"
						: "size-2 shrink-0 rounded-full bg-muted-foreground/30"
				}
			/>
			<span
				className="truncate text-xs text-muted-foreground"
				title={isConnected ? (connectedOrgName ?? undefined) : undefined}
			>
				{isConnected ? (
					connectedOrgName ? (
						<Trans>Connected to {connectedOrgName}</Trans>
					) : (
						<Trans>Connected</Trans>
					)
				) : (
					<Trans>Not connected</Trans>
				)}
			</span>
		</div>
	);

	return (
		<div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-3">
			<div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
				<div className="flex size-8 shrink-0 items-center justify-center text-foreground">
					{icon}
				</div>
				<div className="min-w-0">
					<div className="flex items-center gap-2 text-sm font-medium">
						{name}
						{showProBadge && (
							<Badge variant="default">
								<Trans>PRO</Trans>
							</Badge>
						)}
					</div>
					<div className="text-xs text-muted-foreground mt-0.5 truncate">
						{description}
					</div>
				</div>
			</div>
			<div className="flex min-w-0 max-w-full items-center gap-3">
				{status}
				<Button
					variant="outline"
					size="sm"
					onClick={onManage}
					className="shrink-0 gap-2"
				>
					<HiOutlineArrowTopRightOnSquare className="size-4" />
					{isConnected ? <Trans>Manage</Trans> : <Trans>Connect</Trans>}
				</Button>
			</div>
		</div>
	);
}
