export const STAND_IN_DIRECTORY = import.meta.dirname;

export { WEB_TITLE_PREFIX } from "./title-prefix";

export const STAND_INS: Record<string, string> = {
	"next/link": "next-link.tsx",
	"next/navigation": "next-navigation.ts",
	"next/image": "next-image.tsx",
	"@/env": "env.ts",
	"@/trpc/react": "trpc-react.tsx",
	"@superset/auth/client": "auth-client.ts",
};
