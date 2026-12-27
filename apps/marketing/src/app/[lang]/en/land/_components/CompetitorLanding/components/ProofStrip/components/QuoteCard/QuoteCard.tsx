"use client";

import { useLingui } from "@lingui/react";
import Image from "next/image";
import type { Testimonial } from "@/app/[lang]/components/WallOfLoveSection/constants";

export function QuoteCard({ testimonial }: { testimonial: Testimonial }) {
	const { i18n } = useLingui();
	return (
		<a
			href={testimonial.url}
			target="_blank"
			rel="noopener noreferrer"
			className="flex h-full flex-col border border-border bg-card p-5 transition-colors hover:border-muted-foreground/50"
		>
			<p className="flex-1 whitespace-pre-line text-foreground leading-relaxed">
				{testimonial.content}
			</p>
			<div className="mt-5 flex items-center gap-3">
				<Image
					src={testimonial.avatar}
					alt=""
					width={36}
					height={36}
					className="size-9 rounded-full object-cover"
				/>
				<div className="min-w-0 text-sm">
					<p className="font-medium text-foreground">{testimonial.author}</p>
					<p className="truncate text-muted-foreground">
						{testimonial.role ? i18n._(testimonial.role) : testimonial.handle}
					</p>
				</div>
			</div>
		</a>
	);
}
