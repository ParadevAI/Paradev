import { Trans, useLingui } from "@lingui/react/macro";
import { LuZap } from "react-icons/lu";
import { ShimmerText } from "@/app/[lang]/components/ShimmerText";
import { AUTOMATIONS } from "../../../../constants";

export function AutomationsScene() {
	const { t } = useLingui();

	return (
		<div className="mx-auto w-full max-w-[760px] px-7 pt-24">
			<div className="mb-6 flex items-center gap-3 text-2xl font-medium tracking-tight">
				<span className="grid size-10 place-items-center rounded-xl bg-amber-100 text-amber-700">
					<LuZap className="size-5" />
				</span>
				<Trans>Automations</Trans>
			</div>
			<div className="grid grid-cols-[1fr_180px_130px] items-center gap-x-4 overflow-hidden rounded-xl border border-foreground/10 shadow-xs">
				<div className="col-span-3 grid grid-cols-subgrid bg-muted/50 py-3 pl-5 text-sm font-medium text-foreground/65">
					<span>
						<Trans>Name</Trans>
					</span>
					<span>
						<Trans>Schedule</Trans>
					</span>
					<span>
						<Trans>Last run</Trans>
					</span>
				</div>
				{AUTOMATIONS.map((automation) => (
					<div
						key={automation.name}
						className={`col-span-3 grid min-h-16 grid-cols-subgrid items-center border-t border-foreground/10 pl-5 ${automation.running ? "bg-cobalt/5" : ""}`}
					>
						<span className="flex items-center gap-2 text-foreground">
							<LuZap
								className={`size-4 ${automation.running ? "text-cobalt" : "text-foreground/50"}`}
							/>
							<span className="font-mono text-sm">{automation.name}</span>
						</span>
						<span className="text-muted-foreground">
							{t(automation.schedule)}
						</span>
						{automation.running ? (
							<span className="flex w-fit items-center gap-2 rounded-full bg-cobalt/10 px-2.5 py-1">
								<span className="size-1.5 rounded-full bg-cobalt" />
								<ShimmerText>
									<Trans>running</Trans>
								</ShimmerText>
							</span>
						) : (
							<span className="w-fit rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
								{t(automation.lastRun)}
							</span>
						)}
					</div>
				))}
			</div>
		</div>
	);
}
