import { msg } from "@lingui/core/macro";
import {
	TESTIMONIALS,
	type Testimonial,
} from "@/app/[lang]/components/WallOfLoveSection/constants";

interface DirectMessage
	extends Pick<Testimonial, "id" | "author" | "content" | "role"> {
	directMessage: true;
}

const MORE_TESTIMONIALS: Testimonial[] = [
	{
		id: "ro10072000",
		content:
			"congrats guys!! been on superset since april and honestly haven't opened cursor, claude desktop or warp since. best code editor @ParadevAI",
		author: "Rohith",
		handle: "@ro10072000",
		avatar: "https://unavatar.io/twitter/ro10072000",
		url: "https://x.com/ro10072000/status/2114821356865155398",
	},
	{
		id: "aidailyprimer",
		content:
			"used conductor since its inception but limited across many dimensions and hard to customise. switched to @superset_sh and haven’t looked back",
		author: "AI Engineer Pigeon",
		handle: "@aidailyprimer",
		avatar: "https://unavatar.io/twitter/aidailyprimer",
		url: "https://x.com/aidailyprimer/status/2010470703556919781",
	},
	{
		id: "taybgibb",
		content:
			"I have been looking for the perfect agentic coding experience for a while, and I have tried everything. I mean everything.\n\nI recently found @superset_sh and man, they got it right in my opinion.",
		author: "Taylor Gibb",
		handle: "@taybgibb",
		avatar: "https://unavatar.io/twitter/taybgibb",
		url: "https://x.com/taybgibb/status/2089788463260328420",
	},
	{
		id: "LeosReal",
		content:
			"hasn’t been a day i haven’t used superset since onboarding\n\ncomplete paradigm shift on how i use ai to code",
		author: "Leo",
		handle: "@LeosReal",
		avatar: "https://unavatar.io/twitter/LeosReal",
		url: "https://x.com/LeosReal/status/2027306293858586745",
	},
	{
		id: "roshanroy",
		content: "… We love using @ParadevAI for our automations. …",
		author: "Roshan Jonnalagadda",
		handle: "@roshanroy",
		avatar: "https://unavatar.io/twitter/roshanroy",
		url: "https://x.com/roshanroy/status/2134868859849244682",
	},
	{
		id: "ChaseMcDou",
		content:
			"@superset_sh is a sick product - love OS since I don’t have to wait for someone else to fix bugs",
		author: "Chase McDougall",
		handle: "@ChaseMcDou",
		avatar: "https://unavatar.io/twitter/ChaseMcDou",
		url: "https://x.com/ChaseMcDou/status/2013458004977373643",
	},
];

const DIRECT_MESSAGES: DirectMessage[] = [
	{
		id: "dm-ludo-granger",
		content:
			"… I left Paradev for Conductor for a week because the answers were not fast enough. … So I migrated back to Paradev today, and it’s just insane how much you have shipped in a week. My experience is so back! …",
		author: "Ludo Granger",
		role: msg({ message: "YC F25" }),
		directMessage: true,
	},
	{
		id: "dm-kyle-jung",
		content:
			"Dude been using Superset extensively, completely ditched conductor and the codex app. So great",
		author: "Kyle Jung",
		directMessage: true,
	},
	{
		id: "dm-tom-redman",
		content: "… we use superset extensively at my startup. Love it. …",
		author: "Tom Redman",
		directMessage: true,
	},
	{
		id: "dm-jimmy-hatzell",
		content:
			"hey im loving the product. i just moved my worktrees to a remote machine and it honestly works insanely well. …",
		author: "Jimmy Hatzell",
		directMessage: true,
	},
	{
		id: "dm-koller",
		content:
			"… how awesome and cool superset is, is really the only way my team and I can work in our mono repo …",
		author: "Koller",
		directMessage: true,
	},
	{
		id: "dm-hayden",
		content:
			"… love what you guys have done with superset. i actually switched from conductor because i like superset better. …",
		author: "hayden",
		directMessage: true,
	},
	{
		id: "dm-adam-tzagournis",
		content:
			"loving Superset so far I'm a happy paying customer. Was a T3 code, cursor, and cmux user, but Superset is by far the best IMO. …",
		author: "Adam Tzagournis",
		directMessage: true,
	},
	{
		id: "dm-arjun-bakhale",
		content:
			"just switched from conductor to superset\n\nBeing able to work from my local checkout instead of exclusively worktrees was a killer features",
		author: "Arjun Bakhale",
		directMessage: true,
	},
	{
		id: "dm-galin-denev",
		content:
			"I must say very good job with superset, so easy to use and fast, keyboard navigation is so good (previously was using conductor) …",
		author: "Galin Denev",
		directMessage: true,
	},
	{
		id: "dm-second1",
		content:
			"I'm not going to be able to live without Superset. Please never stop. …",
		author: "second1",
		directMessage: true,
	},
	{
		id: "dm-rahul-karajgikar",
		content:
			"… been loving superset, using it for the last few months as my daily driver …",
		author: "Rahul Karajgikar",
		directMessage: true,
	},
	{
		id: "dm-nikhil",
		content:
			"… been a user of paradev since the early superset days and its been super instrumental in allowing us to build Nexus",
		author: "Nikhil",
		directMessage: true,
	},
	{
		id: "dm-zhapar",
		content:
			"… I tried every product before but this one was the first one that I was very excited to use and all the features implementation were just what I wanted and needed. …",
		author: "Zhapar",
		directMessage: true,
	},
	{
		id: "dm-quietrocket",
		content:
			"… I finally switched to pro. The remote workspace feature is killer! …",
		author: "QuietRocket",
		directMessage: true,
	},
	{
		id: "dm-elizabeth-yin",
		content:
			"… finally downloaded Superset this weekend (in an attempt to spin up a ton of agents to maximize my Fable use before it goes away in a couple of days 😂) Great product!",
		author: "Elizabeth Yin",
		directMessage: true,
	},
];

export type Review = DirectMessage | (Testimonial & { directMessage?: false });

export const REVIEWS: Review[] = [
	...TESTIMONIALS,
	...MORE_TESTIMONIALS,
	...DIRECT_MESSAGES,
];

export const REVIEW_SECTIONS = [
	{
		id: "switching",
		title: msg({ message: "Switching to Paradev from another tool" }),
		reviewIds: [
			"pulkit_gupta2",
			"dm-hayden",
			"dm-ludo-granger",
			"dm-kyle-jung",
			"ro10072000",
			"aidailyprimer",
			"dm-adam-tzagournis",
			"luk_designer",
			"ericclemmons",
			"dm-arjun-bakhale",
			"taybgibb",
			"dm-galin-denev",
			"MrJamesHenry",
			"ivenvd",
		],
	},
	{
		id: "daily-use",
		title: msg({ message: "Using Paradev every day" }),
		reviewIds: [
			"juristr",
			"dm-second1",
			"dm-tom-redman",
			"dm-koller",
			"arnaud_breton",
			"dm-rahul-karajgikar",
			"LeosReal",
			"dm-nikhil",
			"jalcowastaken",
			"chrislaupama",
			"dm-zhapar",
			"blader",
			"abhiaiyer",
			"jamesfong",
		],
	},
	{
		id: "parallel-agents",
		title: msg({ message: "Running coding agents in parallel" }),
		reviewIds: [
			"AIC_Hugo",
			"dm-jimmy-hatzell",
			"dm-quietrocket",
			"dm-elizabeth-yin",
			"jokull",
			"charlielamb",
			"therealdajayi",
			"fcoury",
			"roshanroy",
			"TimSuchanek",
			"gregpr07",
			"t_blom",
		],
	},
	{
		id: "product",
		title: msg({ message: "The product and the team" }),
		reviewIds: [
			"ChaseMcDou",
			"mamagnus00",
			"eliasstravik",
			"Aytunc",
			"zachdive",
		],
	},
];
