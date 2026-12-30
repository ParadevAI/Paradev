"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import {
	Carousel,
	type CarouselApi,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "@superset/ui/carousel";
import { useInView } from "framer-motion";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { AppMockup } from "../AppMockup";
import { DEMO_OPTIONS } from "./constants";

const arrowStyle =
	"static size-10 shrink-0 translate-y-0 border-foreground/15 bg-card shadow-xs transition-transform active:scale-95 pointer-coarse:size-11";

export function ProductDemo({ withIntro = false }: { withIntro?: boolean }) {
	const { t } = useLingui();
	const [api, setApi] = useState<CarouselApi>();
	const [selected, setSelected] = useState(0);
	const preview = useRef<HTMLDivElement>(null);
	const visible = useInView(preview);

	useEffect(() => {
		if (!api) return;
		const select = () => setSelected(api.selectedScrollSnap());
		select();
		api.on("select", select).on("reInit", select);
		return () => {
			api.off("select", select).off("reInit", select);
		};
	}, [api]);

	return (
		<Carousel
			aria-label={t({ message: "How it works" })}
			setApi={setApi}
			opts={{
				loop: true,
				duration: 26,
				breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
			}}
			className="flex w-full flex-col items-center gap-6"
		>
			{withIntro && (
				<div className="mx-auto grid max-w-3xl text-center">
					<p className="mb-4 text-sm text-muted-foreground">
						<Trans>How it works</Trans>
					</p>
					<div className="grid" aria-live="polite" aria-atomic="true">
						{DEMO_OPTIONS.map((option, index) => (
							<div
								key={option.id}
								aria-hidden={index !== selected}
								className={`col-start-1 row-start-1 motion-safe:transition-[opacity,translate] motion-safe:duration-300 ${selected === index ? "" : "pointer-events-none opacity-0 motion-safe:translate-y-1.5"}`}
							>
								<h2 className="display-heading">{t(option.title)}</h2>
								<p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-muted-foreground">
									{t(option.description)}
								</p>
							</div>
						))}
					</div>
				</div>
			)}
			<div className="flex w-full max-w-4xl items-center justify-center gap-2 sm:gap-4">
				<CarouselPrevious className={arrowStyle} />
				<div className="site-segments min-w-0 flex-1">
					<div className="relative grid w-full auto-rows-fr grid-cols-2 sm:grid-cols-4">
						<span
							aria-hidden
							className="pointer-events-none absolute h-1/2 w-1/2 rounded-[10px] bg-card shadow-[0_1px_2px_#1419120c,0_2px_5px_#14191210] ring-1 ring-foreground/5 motion-safe:transition-transform motion-safe:duration-300 sm:h-full sm:w-1/4 sm:translate-x-(--wide) max-sm:translate-x-(--narrow) max-sm:translate-y-(--row)"
							style={
								{
									"--wide": `${selected * 100}%`,
									"--narrow": `${(selected % 2) * 100}%`,
									"--row": `${Math.floor(selected / 2) * 100}%`,
								} as CSSProperties
							}
						/>
						{DEMO_OPTIONS.map((option, index) => (
							<button
								type="button"
								key={option.id}
								aria-pressed={selected === index}
								onClick={() => api?.scrollTo(index)}
								className="site-segment min-w-0 text-balance px-1.5 leading-tight aria-pressed:bg-transparent aria-pressed:shadow-none sm:px-3 lg:py-2.5"
							>
								<option.icon
									aria-hidden
									className={`hidden size-4 shrink-0 md:block ${selected === index ? "text-pine" : ""}`}
								/>
								<span className="[overflow-wrap:anywhere]">
									{t(option.label)}
								</span>
							</button>
						))}
					</div>
				</div>
				<CarouselNext className={arrowStyle} />
			</div>
			<div
				ref={preview}
				className="w-full overflow-hidden rounded-2xl ring-1 ring-inset ring-foreground/5"
			>
				<CarouselContent className="cursor-grab touch-pan-y select-none active:cursor-grabbing">
					{DEMO_OPTIONS.map((option, index) => (
						<CarouselItem
							key={option.id}
							aria-hidden={index !== selected}
							aria-label={t(option.label)}
						>
							<div className="pointer-events-none rounded-2xl bg-[#141414] bg-[url(/vision/blocks/pattern.png)] bg-cover bg-center p-2.5 sm:p-8 lg:p-[4.5%] [&>div]:shadow-[0_3px_6px_#181c1510,0_12px_28px_#181c1512]">
								<AppMockup
									activeDemo={option.id}
									playing={visible && selected === index}
								/>
							</div>
						</CarouselItem>
					))}
				</CarouselContent>
			</div>
		</Carousel>
	);
}
