import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@superset/ui/dialog";
import {
	ArrowUpRight,
	Clock3,
	Cloud,
	Layers,
	MonitorSmartphone,
} from "lucide-react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { CloudDemo } from "./components/CloudDemo";

interface CloudAnnouncementDialogProps {
	onDismiss: () => void;
}

export function CloudAnnouncementDialog({
	onDismiss,
}: CloudAnnouncementDialogProps) {
	const { t } = useLingui();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const highlights = [
		[
			MonitorSmartphone,
			t({ message: "Start cloud tasks from your phone or laptop" }),
		],
		[Layers, t({ message: "Run agents in parallel on separate machines" })],
		[Clock3, t({ message: "Schedule overnight automations" })],
	] as const;

	return (
		<Dialog open modal onOpenChange={(open) => !open && onDismiss()}>
			<DialogContent
				showCloseButton={false}
				className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] auto-rows-max gap-0 overflow-y-auto rounded-xl p-0 sm:max-w-[440px] md:max-w-[760px] md:grid-cols-[1fr_1.05fr]"
			>
				<div className="flex min-w-0 flex-col p-6 md:min-h-[400px] md:pt-9 md:pb-7 md:pl-8">
					<div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
						<Cloud className="size-4" aria-hidden />
						<Trans>What's New</Trans>
					</div>
					<DialogTitle className="mt-2.5 text-balance text-[23px] font-medium leading-[1.12] tracking-tight md:mt-3.5 md:max-w-[10.5em] md:text-[26px]">
						<Trans>Introducing Paradev Cloud</Trans>
					</DialogTitle>
					<DialogDescription className="mt-3 text-pretty leading-5">
						<Trans>
							Paradev Cloud keeps your coding agents working after you close
							your laptop.
						</Trans>
					</DialogDescription>
					<ul className="mt-4 flex flex-col gap-2.5 text-sm tracking-[-0.012em] md:mt-6">
						{highlights.map(([Icon, label]) => (
							<li key={label} className="flex items-start gap-2.5 text-pretty">
								<Icon
									className="mt-0.5 size-4 shrink-0 text-muted-foreground"
									aria-hidden
								/>
								{label}
							</li>
						))}
					</ul>
					<div className="mt-auto flex flex-wrap items-center gap-1.5 pt-5 md:pt-7">
						<Button onClick={onDismiss}>
							<Trans>Got it</Trans>
						</Button>
						<Button
							variant="ghost"
							className="text-muted-foreground"
							onClick={() => openUrl.mutate(`${COMPANY.MARKETING_URL}/cloud`)}
						>
							<Trans>Learn more</Trans>
							<ArrowUpRight className="size-3.5" aria-hidden />
						</Button>
					</div>
				</div>
				<CloudDemo />
			</DialogContent>
		</Dialog>
	);
}
