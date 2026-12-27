import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { COMPANY } from "@superset/shared/constants";

const trustHost = new URL(COMPANY.TRUST_URL).host;

export interface EnterpriseFAQItem {
	id: string;
	question: MessageDescriptor;
	answer: MessageDescriptor;
	link?: { href: string; label: MessageDescriptor };
}

export const ENTERPRISE_FAQ_ITEMS: EnterpriseFAQItem[] = [
	{
		id: "whatIsEnterprise",
		question: msg({
			message: "What is Paradev Enterprise?",
		}),
		answer: msg({
			message:
				"Paradev Enterprise is Paradev for teams. Reach out to learn more about what's included and how it can work for your organization.",
		}),
	},
	{
		id: "getStarted",
		question: msg({
			message: "How do I get started?",
		}),
		answer: msg({
			message:
				"Fill out the contact form on this page and our team will reach out to learn about your needs and walk you through next steps.",
		}),
	},
	{
		id: "pricing",
		question: msg({
			message: "How does pricing work?",
		}),
		answer: msg({
			message:
				"Pricing depends on your team and use case. Get in touch and we'll put together a plan that works for you.",
		}),
	},
	{
		id: "dataSecurity",
		question: msg({
			message: "Is my data secure?",
		}),
		answer: msg({
			message: `Paradev runs locally on your developers' machines. We don't store your code or AI conversations, and Paradev has completed a SOC 2 Type II audit with an independent auditor. Request the report and review our security documentation at ${trustHost}.`,
		}),
	},
	{
		id: "dpa",
		question: msg({
			message: "Do you offer a Data Processing Agreement?",
		}),
		answer: msg({
			message:
				"Yes. Our DPA applies to every organization on a paid Paradev plan. Paradev has already signed it, so you do not need to sign anything. It includes the EU Standard Contractual Clauses and the UK Addendum.",
		}),
		link: { href: "/dpa", label: msg({ message: "Read the DPA" }) },
	},
];
