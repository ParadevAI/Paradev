import { useLingui } from "@lingui/react/macro";
import { WaveSpinner } from "@superset/ui/atoms/WaveSpinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { HiCheckCircle, HiXCircle } from "react-icons/hi2";
import {
	BUILD_ERROR_LABELS,
	BUILD_STATUS_LABELS,
	buildErrorHint,
	type EnvironmentBuild,
} from "renderer/routes/_authenticated/components/EnvironmentView/components/EnvironmentHistory/utils/environmentBuildMeta";

interface EnvironmentBuildStatusProps {
	status: EnvironmentBuild["status"];
	error?: string | null;
	className?: string;
}

export function EnvironmentBuildStatus({
	status,
	error,
	className,
}: EnvironmentBuildStatusProps) {
	const { i18n } = useLingui();
	const label = (
		<span className={cn("inline-flex items-center gap-2", className)}>
			{status === "succeeded" ? (
				<HiCheckCircle className="size-4 shrink-0 text-emerald-500" />
			) : status === "failed" ? (
				<HiXCircle className="size-4 shrink-0 text-destructive" />
			) : (
				<span className="flex size-4 shrink-0 items-center justify-center">
					<WaveSpinner className="text-foreground/80" />
				</span>
			)}
			{i18n._(BUILD_STATUS_LABELS[status])}
		</span>
	);
	if (status !== "failed" || !error) return label;
	const fixed = BUILD_ERROR_LABELS[error];
	const hint = fixed ? null : buildErrorHint(error);
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					className="cursor-help rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
					type="button"
				>
					{label}
				</button>
			</TooltipTrigger>
			<TooltipContent
				className={cn(
					"max-w-md whitespace-pre-wrap",
					!fixed && "font-mono text-[11px]",
				)}
			>
				{fixed ? i18n._(fixed) : error}
				{hint && <p className="mt-2 font-sans text-xs">{i18n._(hint)}</p>}
			</TooltipContent>
		</Tooltip>
	);
}
