import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@superset/ui/tabs";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { LuRotateCw, LuUsers, LuX } from "react-icons/lu";

const TAB =
	"-mb-px h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-0 text-muted-foreground hover:text-foreground data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent";

interface Filters {
	status: "all" | "unsuccessful" | "missed" | "failed";
	scope: "all" | "mine";
}

interface RunHistoryTabsProps extends Filters {
	onChange: (filters: Filters) => void;
	selectedCount: number;
	isRunning: boolean;
	onRunAgain: () => void;
	children: ReactNode;
}

export function RunHistoryTabs({
	status,
	scope,
	onChange,
	selectedCount,
	isRunning,
	onRunAgain,
	children,
}: RunHistoryTabsProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	return (
		<Tabs
			className="mt-4 gap-4"
			value={status === "all" ? "all" : "unsuccessful"}
			onValueChange={(value) => {
				if (value === "all" || value === "unsuccessful")
					onChange({ status: value, scope });
			}}
		>
			<div className="flex flex-wrap items-center gap-4 border-b border-border">
				<TabsList
					aria-label={t({ message: "Run history" })}
					className="h-auto gap-6 rounded-none bg-transparent p-0"
				>
					<TabsTrigger className={TAB} value="all">
						<Trans>All runs</Trans>
					</TabsTrigger>
					<TabsTrigger className={TAB} value="unsuccessful">
						<Trans>Needs retry</Trans>
					</TabsTrigger>
				</TabsList>
				{(status === "failed" || status === "missed") && (
					<span className="inline-flex items-center gap-1 rounded-md border border-border pl-2 text-xs">
						{status === "failed" ? (
							<Trans>failed</Trans>
						) : (
							<Trans>missed</Trans>
						)}
						<Button
							type="button"
							variant="ghost"
							size="icon-sm"
							className="size-6"
							aria-label={t({ message: "Clear filter" })}
							onClick={() => onChange({ status: "unsuccessful", scope })}
						>
							<LuX className="size-3" />
						</Button>
					</span>
				)}
				<div className="ml-auto flex flex-wrap items-center justify-end gap-3 py-1">
					<Select
						value={scope}
						onValueChange={(value) => {
							if (value === "all" || value === "mine")
								onChange({ status, scope: value });
						}}
					>
						<SelectTrigger
							size="sm"
							aria-label={t({ message: "Owner" })}
							className="gap-1.5 border-0 px-1 text-muted-foreground shadow-none hover:text-foreground dark:bg-transparent dark:hover:bg-transparent"
						>
							<LuUsers className="size-3.5" />
							<SelectValue />
						</SelectTrigger>
						<SelectContent align="end">
							<SelectItem value="all">
								<Trans>Everyone</Trans>
							</SelectItem>
							<SelectItem value="mine">
								<Trans>Only me</Trans>
							</SelectItem>
						</SelectContent>
					</Select>
					{selectedCount > 0 && (
						<Button
							type="button"
							size="sm"
							className="h-8 gap-1.5 px-3"
							disabled={isRunning}
							onClick={onRunAgain}
						>
							<SpinningIcon
								icon={LuRotateCw}
								className={cn("size-3.5", isRunning && "animate-spin")}
							/>
							<Trans>Run again</Trans>
							<span className="tabular-nums text-xs opacity-70">
								{formatNumber(selectedCount)}
							</span>
						</Button>
					)}
				</div>
			</div>
			<TabsContent value="all">{children}</TabsContent>
			<TabsContent value="unsuccessful">{children}</TabsContent>
		</Tabs>
	);
}
