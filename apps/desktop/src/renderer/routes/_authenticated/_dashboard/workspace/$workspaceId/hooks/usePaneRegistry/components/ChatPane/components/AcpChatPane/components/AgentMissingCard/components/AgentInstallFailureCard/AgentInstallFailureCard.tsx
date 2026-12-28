import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@superset/ui/dropdown-menu";
import type { ReactNode } from "react";
import { LuArrowUpRight } from "react-icons/lu";
import { AgentIcon } from "renderer/components/AgentIcon";
import type { CodingAgentId } from "renderer/routes/_authenticated/components/CodingAgentSetup";
import {
	type ToolInstallFailure,
	type ToolInstallProgressProps,
	useToolInstallFailure,
} from "renderer/routes/_authenticated/components/ToolInstallProgress";
import { ActionCard } from "../../../../../../../ActionCard";
import { ActionCardMenu } from "../../../../../../../ActionCardMenu";

interface AgentInstallFailureCardProps
	extends Omit<ToolInstallProgressProps, "state" | "onCancel"> {
	agent: CodingAgentId;
	reason: ToolInstallFailure;
	menuItems?: ReactNode;
	children?: ReactNode;
}

export function AgentInstallFailureCard({
	agent,
	name,
	vendor,
	reason,
	manualInstall,
	onRetry,
	onCheckAgain,
	menuItems,
	children,
}: AgentInstallFailureCardProps) {
	const { message, checking, stillMissing, checkAgain } = useToolInstallFailure(
		name,
		vendor,
		onCheckAgain,
	);
	const unsupported = reason === "unsupported";
	const openManual = () =>
		window.open(manualInstall.url, "_blank", "noopener,noreferrer");
	const manual = (
		<>
			{manualInstall.label}
			<LuArrowUpRight className="size-3" />
		</>
	);
	const check = checking ? (
		<Trans>Checking…</Trans>
	) : (
		<Trans>Check again</Trans>
	);
	return (
		<ActionCard
			aria-label={name}
			icon={<AgentIcon presetId={agent} className="size-6" />}
			title={name}
			description={
				<span role="alert">
					{stillMissing ? (
						<Trans>Paradev still can't find {name}.</Trans>
					) : unsupported ? (
						<Trans>Automatic installation requires macOS.</Trans>
					) : (
						message(reason)
					)}
				</span>
			}
			actions={
				<>
					{(!unsupported || menuItems) && (
						<ActionCardMenu>
							{!unsupported && (
								<>
									<DropdownMenuItem onSelect={openManual}>
										{manual}
									</DropdownMenuItem>
									<DropdownMenuItem
										disabled={checking}
										onSelect={() => void checkAgain()}
									>
										{check}
									</DropdownMenuItem>
									{menuItems && <DropdownMenuSeparator />}
								</>
							)}
							{menuItems}
						</ActionCardMenu>
					)}
					{unsupported ? (
						<>
							<Button
								variant="ghost"
								size="sm"
								disabled={checking}
								onClick={() => void checkAgain()}
							>
								{check}
							</Button>
							<Button size="sm" onClick={openManual}>
								{manual}
							</Button>
						</>
					) : (
						<Button size="sm" disabled={checking} onClick={onRetry}>
							<Trans>Try again</Trans>
						</Button>
					)}
				</>
			}
		>
			{children}
		</ActionCard>
	);
}
