import Image from "next/image";

export function MobileDemo() {
	return (
		<div className="relative mx-auto aspect-square w-full max-w-[560px] overflow-hidden border border-border">
			<Image
				src="/changelog/2026-11-22-mobile-home-hosts.png"
				alt="Paradev on a phone, listing workspaces on a computer and in the cloud"
				fill
				sizes="(min-width: 1024px) 560px, 100vw"
				className="scale-110 object-cover"
			/>
		</div>
	);
}
