import { Trans, useLingui } from "@lingui/react/macro";
import { FAQDisclosure } from "@/app/[lang]/components/FAQDisclosure";
import { FAQ_ITEMS } from "@/app/[lang]/components/FAQSection";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { BODY_TYPE, LINK, PAGE_MARGIN } from "../../constants";

export function Questions() {
	const { i18n } = useLingui();

	return (
		<section
			className={`pt-24 pb-32 lg:grid lg:grid-cols-12 lg:gap-x-6 lg:pt-40 lg:pb-56 ${PAGE_MARGIN}`}
		>
			<h2
				className={`font-semibold text-foreground lg:col-span-4 ${BODY_TYPE}`}
			>
				<Trans>
					Frequently
					<br />
					asked questions
				</Trans>
			</h2>
			<div className="mt-4 lg:col-span-8 lg:-mt-6">
				{FAQ_ITEMS.map((item) => (
					<FAQDisclosure
						key={item.id}
						name="home-faq"
						question={i18n._(item.question)}
					>
						<p className="max-w-[44rem]">{i18n._(item.answer)}</p>
						{item.link && (
							<LocaleLink
								href={item.link.href}
								className={`inline-block ${LINK}`}
							>
								{i18n._(item.link.label)}
							</LocaleLink>
						)}
					</FAQDisclosure>
				))}
			</div>
		</section>
	);
}
