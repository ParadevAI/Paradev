import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { Feature } from "./agents";

export const FEATURES: {
	id: Feature;
	name: MessageDescriptor;
	meaning: MessageDescriptor;
}[] = [
	{
		id: "status",
		name: msg({
			message: "status",
			context: "column of a table: the agent reports its status",
		}),
		meaning: msg({
			message: "Shows whether it is working, waiting for you or done.",
		}),
	},
	{
		id: "resume",
		name: msg({
			message: "resume",
			context: "column of a table: the agent resumes after a restart",
		}),
		meaning: msg({ message: "Can resume its session after a restart." }),
	},
	{
		id: "usage",
		name: msg({
			message: "usage",
			context: "column of a table: the agent has a usage history",
		}),
		meaning: msg({ message: "Its token use is on the Usage page." }),
	},
	{
		id: "quota",
		name: msg({
			message: "quota",
			context: "column of a table: the agent has a quota meter",
		}),
		meaning: msg({ message: "Settings shows the limits of your plan." }),
	},
];
