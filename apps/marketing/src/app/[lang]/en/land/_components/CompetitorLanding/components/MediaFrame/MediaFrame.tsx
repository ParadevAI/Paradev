import Image from "next/image";
import type { LandingMedia } from "../../../../competitor-copy";

export function MediaFrame({
	media,
	sizes,
	priority = false,
	className = "",
}: {
	media: LandingMedia;
	sizes: string;
	priority?: boolean;
	className?: string;
}) {
	return (
		<div
			className={`relative overflow-hidden rounded-[2px] border border-border bg-[#0b0b0b] ${className}`}
		>
			<Image
				src={media.src}
				width={media.width}
				height={media.height}
				alt={media.alt}
				sizes={sizes}
				priority={priority}
				className="absolute inset-0 size-full object-cover"
				style={{
					objectPosition: media.focus,
					transform: media.zoom ? `scale(${media.zoom})` : undefined,
					transformOrigin: media.focus,
				}}
			/>
		</div>
	);
}
