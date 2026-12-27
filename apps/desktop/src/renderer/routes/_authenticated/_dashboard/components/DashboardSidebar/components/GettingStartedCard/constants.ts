import { msg } from "@lingui/core/macro";
import { GATED_FEATURES } from "renderer/components/Paywall";

export const GETTING_STARTED_STEPS = [
	{
		progressIndex: 1,
		label: msg({ message: "Enable remote access" }),
		feature: GATED_FEATURES.REMOTE_ACCESS,
		to: "/settings/security",
	},
	{
		progressIndex: 0,
		label: msg({ message: "Use Paradev on mobile" }),
		feature: GATED_FEATURES.MOBILE_APP,
		to: "/settings/mobile",
	},
	{
		progressIndex: 2,
		label: msg({ message: "Set up an automation" }),
		feature: GATED_FEATURES.AUTOMATIONS,
		to: "/automations",
	},
	{
		progressIndex: 3,
		label: msg({ message: "Connect your GitHub account" }),
		feature: GATED_FEATURES.CLOUD_WORKSPACES,
		to: "/settings/connections",
	},
	{
		progressIndex: 4,
		label: msg({ message: "Set up cloud" }),
		feature: GATED_FEATURES.CLOUD_WORKSPACES,
		opensCloudOnboarding: true,
	},
] as const;
