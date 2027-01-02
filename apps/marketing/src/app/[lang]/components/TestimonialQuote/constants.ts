import type { MessageDescriptor } from "@lingui/core";
import { TESTIMONIALS } from "@/app/[lang]/components/WallOfLoveSection/constants";
import { TESTIMONIALS as PHONE_TESTIMONIALS } from "@/app/[lang]/mobile/components/MobileTestimonials/constants";

interface Quote {
	/** A post stays in its original language. */
	text: string | MessageDescriptor;
	author: string;
	role?: MessageDescriptor;
	url: string;
}

function fromPost(postId: string, excerpt?: string): Quote {
	const post = TESTIMONIALS.find(({ id }) => id === postId);
	if (!post) throw new Error(`Unknown testimonial: ${postId}`);
	return { ...post, text: excerpt ?? post.content };
}

function fromPhoneUser(author: string): Quote {
	const match = PHONE_TESTIMONIALS.find(({ name }) => name === author);
	if (!match) throw new Error(`Unknown testimonial: ${author}`);
	return { text: match.quote, author, role: match.role, url: match.href };
}

export type QuoteId = "worktrees" | "phone" | "orchestration" | "openSource";

export const QUOTES: Record<QuoteId, Quote> = {
	worktrees: fromPost(
		"AIC_Hugo",
		"… my agents run in parallel and never touch each other's files … That's how I got to 496 PRs in October, about 16 a day",
	),
	phone: fromPhoneUser("Jaseem Thayal"),
	orchestration: fromPost("jokull"),
	openSource: fromPost(
		"MrJamesHenry",
		"… superset is open and therefore forkable and inspectable in terms of what it’s doing with all your critically important LLM interactions - that difference is huge for me",
	),
};
