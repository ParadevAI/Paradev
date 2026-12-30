import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { headers } from "next/headers";
import { env } from "@/env";
import { getClientIp } from "./client-ip";

const emailFormRateLimit = new Ratelimit({
	redis: new Redis({
		url: env.KV_REST_API_URL,
		token: env.KV_REST_API_TOKEN,
	}),
	limiter: Ratelimit.slidingWindow(5, "1 h"),
	prefix: "ratelimit:marketing:email-form",
});

export async function checkEmailFormRateLimit(email: string): Promise<boolean> {
	const requestHeaders = await headers();
	const clientIdentifier = getClientIp(requestHeaders) ?? "unknown";
	const normalizedEmail = email.toLowerCase();

	const [clientLimit, emailLimit] = await Promise.all([
		emailFormRateLimit.limit(`client:${clientIdentifier}`),
		emailFormRateLimit.limit(`email:${normalizedEmail}`),
	]);

	return clientLimit.success && emailLimit.success;
}
