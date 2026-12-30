import type { ReactNode } from "react";
import { HiPlus } from "react-icons/hi2";

export function FAQDisclosure({
	id,
	question,
	children,
	name,
	compact = false,
	defaultOpen = false,
}: {
	id?: string;
	question: ReactNode;
	children: ReactNode;
	name: string;
	compact?: boolean;
	defaultOpen?: boolean;
}) {
	return (
		<details
			id={id}
			name={name}
			open={defaultOpen || undefined}
			className={`group scroll-mt-24 border-b border-ink ${compact ? "last:border-b-0" : ""}`}
		>
			<summary
				className={`flex w-full cursor-pointer list-none items-center justify-between text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring [&::-webkit-details-marker]:hidden ${compact ? "py-4" : "py-5"}`}
			>
				<span
					className={`tracking-[-0.015em] text-foreground pr-4 transition-colors group-hover:text-brand ${compact ? "text-sm sm:text-base" : "text-lg font-medium sm:text-xl"}`}
				>
					{question}
				</span>
				<HiPlus
					aria-hidden="true"
					className={`shrink-0 text-muted-foreground transition-[transform,color] duration-200 group-hover:text-brand motion-reduce:transition-none group-open:rotate-45 ${compact ? "size-4" : "size-5"}`}
				/>
			</summary>
			<div
				className={`space-y-3 text-muted-foreground leading-relaxed ${compact ? "pb-5 pr-8 text-sm" : "pb-6 pr-12 text-base"}`}
			>
				{children}
			</div>
		</details>
	);
}
