import type { ImgHTMLAttributes } from "react";

type NextImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
	src: string | { src: string };
	priority?: boolean;
	quality?: number;
	unoptimized?: boolean;
	fill?: boolean;
};

export default function Image({
	src,
	priority: _priority,
	quality: _quality,
	unoptimized: _unoptimized,
	fill,
	style,
	alt,
	...props
}: NextImageProps) {
	return (
		// biome-ignore lint/performance/noImgElement: stands in for next/image, which needs the Next server
		<img
			{...props}
			alt={alt}
			src={typeof src === "string" ? src : src.src}
			style={
				fill
					? {
							position: "absolute",
							inset: 0,
							width: "100%",
							height: "100%",
							...style,
						}
					: style
			}
		/>
	);
}
