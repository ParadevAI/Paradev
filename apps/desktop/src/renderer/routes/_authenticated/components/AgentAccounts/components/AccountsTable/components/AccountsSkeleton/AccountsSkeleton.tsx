import { Skeleton } from "@superset/ui/skeleton";

export function AccountsSkeleton() {
	return (
		<Skeleton
			aria-hidden="true"
			className="divide-y rounded-none bg-transparent motion-reduce:animate-none"
		>
			<div className="flex h-7 items-center gap-3 pl-[50px] pr-4">
				<div className="h-2 w-14 rounded bg-muted" />
				<div className="ml-auto h-2 w-10 rounded bg-muted" />
				<div className="mr-14 h-2 w-12 rounded bg-muted" />
			</div>
			{["w-36", "w-28", "w-32"].map((width) => (
				<div key={width} className="flex h-[52px] items-center gap-3 px-4">
					<div className="size-7 shrink-0 rounded-md bg-muted" />
					<div className="flex flex-1 flex-col gap-1.5">
						<div className={`h-2.5 rounded bg-muted ${width}`} />
						<div className="h-2 w-20 rounded bg-muted" />
					</div>
					<div className="hidden h-2 w-16 rounded bg-muted sm:block" />
					<div className="h-2 w-12 rounded bg-muted" />
					<div className="ml-6 size-4 rounded bg-muted" />
				</div>
			))}
		</Skeleton>
	);
}
