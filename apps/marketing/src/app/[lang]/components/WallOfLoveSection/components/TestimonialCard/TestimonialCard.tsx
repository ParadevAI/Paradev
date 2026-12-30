import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { useState } from "react";
import type { Testimonial } from "../../constants";

export function TestimonialCard({ testimonial }: { testimonial: Testimonial }) {
	const [showOriginal, setShowOriginal] = useState(false);
	const [avatarFailed, setAvatarFailed] = useState(false);

	return (
		<article className="relative flex min-h-[21.875rem] h-full flex-col rounded-[14px] border border-border bg-muted p-6 transition-colors hover:bg-[#efede7]">
			<a
				href={testimonial.url}
				target="_blank"
				rel="noopener noreferrer"
				draggable={false}
				className="flex flex-1 flex-col gap-6 after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand"
			>
				{avatarFailed ? (
					<span
						aria-hidden
						className="grid size-11 place-items-center rounded-full bg-foreground/8"
					>
						{testimonial.author[0]}
					</span>
				) : (
					<Image
						src={testimonial.avatar}
						alt=""
						width={44}
						height={44}
						draggable={false}
						onError={() => setAvatarFailed(true)}
						className="size-11 rounded-full object-cover"
					/>
				)}
				<p className="mt-auto line-clamp-6 whitespace-pre-line text-[1.3125rem] leading-[1.38] tracking-[-0.022em] [overflow-wrap:anywhere]">
					{showOriginal ? testimonial.originalContent : testimonial.content}
				</p>
				<div className="text-sm">
					<div>{testimonial.author}</div>
					<span className="text-muted-foreground">
						{testimonial.role ?? testimonial.handle}
					</span>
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
