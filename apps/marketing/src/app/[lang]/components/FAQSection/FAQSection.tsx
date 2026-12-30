"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import Link from "next/link";
import type { ReactNode } from "react";
import { FAQDisclosure } from "../FAQDisclosure";
import { FAQ_ITEMS } from "./constants";

export interface FAQSectionItem {
	id: string;
	question: string;
	answer: ReactNode;
	link?: { href: string; label: string };
}

export function FAQSection({ items }: { items?: FAQSectionItem[] }) {
	const { t } = useLingui();
	const entries: FAQSectionItem[] =
		items ??
		FAQ_ITEMS.map((item) => ({
			id: item.id,
			question: t(item.question),
			answer: t(item.answer),
			link: item.link && {
				href: item.link.href,
				label: t(item.link.label),
			},
		}));

	return (
		<section className="relative bg-background py-20 lg:pt-32 lg:pb-28">
			<div className="line-shell">
				<div className="grid grid-cols-1 gap-8 lg:grid-cols-[calc(33.8%-1.5rem)_1fr] lg:gap-6">
					<div className="lg:sticky lg:top-24 lg:self-start">
						<h2 className="line-heading">
							<Trans>Questions</Trans>
						</h2>
					</div>

					<div>
						<div className="w-full border-ink border-t">
							{entries.map((item, index) => (
								<FAQDisclosure
									key={item.id}
									name="home-faq"
									defaultOpen={index === 0}
									question={item.question}
								>
									<p>{item.answer}</p>
									{item.link && (
										<Link
											href={item.link.href}
											className="inline-block text-foreground underline underline-offset-4 decoration-border hover:decoration-foreground transition-colors"
										>
											{item.link.label} →
										</Link>
									)}
								</FAQDisclosure>
							))}
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}
