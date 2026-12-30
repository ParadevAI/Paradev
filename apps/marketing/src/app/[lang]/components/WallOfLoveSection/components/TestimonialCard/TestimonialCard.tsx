"use client";

import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { useState } from "react";
import type { Testimonial } from "../../constants";

export function TestimonialCard({ testimonial }: { testimonial: Testimonial }) {
	const [showOriginal, setShowOriginal] = useState(false);
	const [avatarFailed, setAvatarFailed] = useState(false);

	return (
		<article className="relative flex flex-col rounded-md bg-card p-5 transition-[box-shadow,translate] duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_var(--color-ink)]">
			<a
				href={testimonial.url}
				target="_blank"
				rel="noopener noreferrer"
				draggable={false}
				className="flex flex-col gap-4 after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand"
			>
				<div className="flex items-center gap-3">
					{avatarFailed ? (
						<span
							aria-hidden
							className="grid size-9 place-items-center rounded-full bg-foreground/8"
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
							className="size-9 rounded-full object-cover"
						/>
					)}
					<div className="text-[0.8125rem] leading-snug">
						<div className="font-medium">{testimonial.author}</div>
						<span className="text-muted-foreground">
							{testimonial.role ?? testimonial.handle}
						</span>
					</div>
				</div>
				<p className="whitespace-pre-line text-[0.9375rem] leading-[1.5] [overflow-wrap:anywhere]">
					{showOriginal ? testimonial.originalContent : testimonial.content}
				</p>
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
