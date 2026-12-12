import Image from "next/image";

export function FactoryLine() {
	return (
		<div
			aria-hidden
			className="pointer-events-none mt-9 overflow-hidden select-none sm:mt-6"
		>
			<Image
				src="/vision/blocks/staircase.svg"
				alt=""
				width={1600}
				height={460}
				loading="eager"
				className="relative left-1/2 block w-[234%] max-w-none -translate-x-[48%] sm:w-[146%] lg:w-full lg:-translate-x-1/2"
			/>
		</div>
	);
}
