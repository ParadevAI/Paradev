import { Trans } from "@lingui/react/macro";
import { Skeleton } from "@superset/ui/skeleton";

export function AutomationDetailSkeleton() {
	return (
		<div className="flex-1 overflow-hidden px-12 py-8">
			<output className="sr-only">
				<Trans>Loading…</Trans>
			</output>
			<Skeleton
				aria-hidden="true"
				className="bg-transparent motion-reduce:animate-none"
			>
				<div className="mb-1.5 h-8 w-72 max-w-full rounded-md bg-accent" />
				<div className="flex h-7 items-center gap-3">
					<div className="h-4 w-8 rounded-full bg-accent" />
					<div className="h-4 w-48 rounded bg-accent" />
					<div className="ml-auto h-4 w-24 rounded bg-accent" />
				</div>
				<div className="mt-7 flex h-7 items-center justify-between">
					<div className="h-4 w-16 rounded bg-accent" />
					<div className="h-4 w-24 rounded bg-accent" />
				</div>
				<div className="mt-1 space-y-3.5 rounded-lg border border-border p-3">
					<div className="h-5 w-80 max-w-full rounded bg-accent" />
					<div className="h-5 w-[28rem] max-w-full rounded bg-accent" />
				</div>
				<div className="mt-7 mb-2 h-5 w-24 rounded bg-accent" />
				<div className="rounded-xl border border-border bg-card/40">
					<div className="min-h-[240px] space-y-2 px-4 py-3">
						<div className="h-4 w-11/12 rounded bg-accent" />
						<div className="h-4 w-2/3 rounded bg-accent" />
					</div>
					<div className="mb-2.5 flex h-9 items-center justify-between px-4">
						<div className="h-4 w-20 rounded bg-accent" />
						<div className="h-4 w-28 rounded bg-accent" />
					</div>
				</div>
			</Skeleton>
		</div>
	);
}
