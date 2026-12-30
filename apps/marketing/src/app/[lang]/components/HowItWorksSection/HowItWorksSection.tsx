import { ProductDemo } from "../HeroSection/components/ProductDemo";

export function HowItWorksSection() {
	return (
		<section
			id="how-it-works"
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 py-16 sm:px-8 sm:py-24"
		>
			<ProductDemo withIntro />
		</section>
	);
}
