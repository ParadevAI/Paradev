import { receiveQstashSchedule } from "@/lib/scheduled-jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = (request: Request) =>
	receiveQstashSchedule(
		request,
		"renew-chatgpt-sign-ins",
		"/api/cloud-workspaces/jobs/renew-chatgpt-sign-ins",
	);
