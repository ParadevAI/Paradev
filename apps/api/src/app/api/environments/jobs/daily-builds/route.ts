import { receiveQstashSchedule } from "@/lib/scheduled-jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = (request: Request) =>
	receiveQstashSchedule(
		request,
		"environment-daily-builds",
		"/api/environments/jobs/daily-builds",
	);
