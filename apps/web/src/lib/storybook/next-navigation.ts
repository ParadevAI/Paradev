import { useMemo } from "react";
import { fn } from "storybook/test";
import { useWebStory } from "./story-context";

export const storyRouter = {
	push: fn().mockName("router.push"),
	replace: fn().mockName("router.replace"),
	refresh: fn().mockName("router.refresh"),
	back: fn().mockName("router.back"),
	forward: fn().mockName("router.forward"),
	prefetch: fn().mockName("router.prefetch"),
};

export function useRouter() {
	return storyRouter;
}

export function usePathname(): string {
	return useWebStory().pathname ?? "/";
}

export function useSearchParams(): URLSearchParams {
	const { searchParams } = useWebStory();
	return useMemo(() => new URLSearchParams(searchParams), [searchParams]);
}

export function useParams(): Record<string, string> {
	return useWebStory().params ?? {};
}

export function redirect(url: string): never {
	throw new Error(`redirect(${url}) is not available in a story`);
}

export function notFound(): never {
	throw new Error("notFound() is not available in a story");
}
