import { useLingui } from "@lingui/react/macro";
import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

interface ToolBlockProps {
	tool: { art: string; label: string; path: string };
	compact?: boolean;
}

export function ToolBlock({
	tool: { art, label, path },
	compact,
}: ToolBlockProps) {
	const { i18n } = useLingui();
	return (
		<Link
			href={
				i18n.locale === "en" || !path.startsWith("/")
					? path
					: `/${i18n.locale}${path}`
			}
			className={`group flex min-w-0 flex-col justify-between transition-colors hover:bg-white/[0.035] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-sun ${compact ? "flex-1 rounded-lg p-2" : "border-r border-b border-white/10 px-4 pt-3 pb-4 sm:px-6 sm:pt-5 sm:pb-6"}`}
		>
			<div
				className={`flex items-center justify-center overflow-hidden ${compact ? "h-24 sm:h-32" : "aspect-[4/3]"}`}
			>
				<Image
					alt=""
					src={`/vision/blocks/${art}.png`}
					width={640}
					height={360}
					sizes="(max-width: 767px) 60vw, (max-width: 1280px) 30vw, 360px"
					className={`h-auto max-w-none shrink-0 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:-translate-y-1.5 ${compact ? "w-[min(137%,14rem)]" : "w-[133.333%]"}`}
				/>
			</div>
			<span
				className={`flex items-center gap-2 text-sm tracking-[-0.015em] sm:text-base ${compact ? "justify-center text-center" : "mt-4 justify-between"}`}
			>
				{label}
				<ArrowUpRight
					aria-hidden
					className="size-4 shrink-0 text-paper/60 transition-colors group-hover:text-sun"
				/>
			</span>
		</Link>
	);
}
