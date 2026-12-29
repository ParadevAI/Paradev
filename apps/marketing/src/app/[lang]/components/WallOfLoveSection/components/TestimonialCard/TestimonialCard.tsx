import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { useState } from "react";
import type { Testimonial } from "../../constants";

export function TestimonialCard({ testimonial }: { testimonial: Testimonial }) {
	const [showOriginal, setShowOriginal] = useState(false);

	return (
		<article className="relative flex h-full flex-col rounded-2xl bg-muted/75 p-6 ring-1 ring-inset ring-foreground/5 transition-colors hover:bg-muted">
			<a
				href={testimonial.url}
				target="_blank"
				rel="noopener noreferrer"
				draggable={false}
				className="flex flex-1 flex-col justify-between gap-6 after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand"
			>
				<p className="whitespace-pre-line text-base leading-relaxed tracking-[-0.012em] [overflow-wrap:anywhere]">
					{showOriginal ? testimonial.originalContent : testimonial.content}
				</p>
				<div className="flex items-start gap-3">
					<Image
						src={testimonial.avatar}
						alt=""
						width={40}
						height={40}
						draggable={false}
						className="size-10 rounded-full object-cover"
					/>
					<div className="min-w-0 flex-1 text-sm">
						<div className="font-medium">{testimonial.author}</div>
						<span className="text-muted-foreground">
							{testimonial.role ?? testimonial.handle}
						</span>
					</div>
				</div>
			</a>
			{testimonial.originalContent && (
				<div className="relative mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
					{!showOriginal && (
						<span>
							<Trans>Translated</Trans>
						</span>
					)}
					<button
						type="button"
						onClick={() => setShowOriginal(!showOriginal)}
						className="py-1 text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:text-brand"
					>
						{showOriginal ? (
							<Trans>Show translation</Trans>
						) : (
							<Trans>Show original</Trans>
						)}
					</button>
				</div>
			)}
		</article>
	);
}
