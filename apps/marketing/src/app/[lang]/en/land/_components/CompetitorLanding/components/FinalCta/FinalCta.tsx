import { DownloadCta } from "../DownloadCta";

export function FinalCta({ line }: { line: string }) {
	return (
		<section className="border-border border-t py-16 sm:py-24">
			<div className="mx-auto flex max-w-7xl flex-col items-center gap-8 px-6 text-center sm:px-8">
				<h2 className="max-w-3xl font-light text-3xl text-foreground leading-[1.1] tracking-tight sm:text-5xl">
					{line}
				</h2>
				<DownloadCta source="footer" />
				<p className="font-mono text-muted-foreground text-xs">
					Free for one user · macOS and Linux
				</p>
			</div>
		</section>
	);
}
