import { FAQDisclosure } from "@/app/[lang]/components/FAQDisclosure";
import type { FaqItem } from "../../../../competitor-copy";

export function Faq({ items }: { items: FaqItem[] }) {
	return (
		<section
			aria-labelledby="faq-heading"
			className="border-border border-t py-14 sm:py-20"
		>
			<div className="mx-auto grid max-w-7xl gap-8 px-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
				<h2
					id="faq-heading"
					className="font-medium text-2xl text-foreground tracking-tight sm:text-4xl"
				>
					Questions
				</h2>
				<div className="border-border border-t">
					{items.map((item) => (
						<FAQDisclosure
							key={item.question}
							name="ad-faq"
							question={item.question}
							compact
						>
							<p>{item.answer}</p>
							{item.link && (
								<a
									href={item.link.href}
									className="inline-block text-foreground underline underline-offset-4 hover:text-brand"
								>
									{item.link.label}
								</a>
							)}
						</FAQDisclosure>
					))}
				</div>
			</div>
		</section>
	);
}
