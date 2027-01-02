import { getImageProps } from "next/image";

interface Crop {
	src: string;
	width: number;
	height: number;
	sizes: string;
}

interface PhotoProps {
	alt: string;
	wide: Crop;
	narrow?: Crop;
	className?: string;
}

export function Photo({ alt, wide, narrow = wide, className }: PhotoProps) {
	const { props: wideProps } = getImageProps({ ...wide, alt });
	const { props: narrowProps } = getImageProps({ ...narrow, alt });

	return (
		<picture>
			<source
				media="(min-width: 48rem)"
				srcSet={wideProps.srcSet}
				sizes={wideProps.sizes}
				width={wide.width}
				height={wide.height}
			/>
			<img {...narrowProps} alt={alt} className={className} />
		</picture>
	);
}
