import { Image } from "expo-image";
import { SvgXml } from "react-native-svg";
import { THEME } from "@/lib/theme";
import { PLUGIN_SVGS } from "./artwork";

const PLUGIN_IMAGES: Record<string, number> = {
	airtable: require("@/assets/plugins/airtable.png"),
	apify: require("@/assets/plugins/apify.png"),
	axiom: require("@/assets/plugins/axiom.png"),
	beeper: require("@/assets/plugins/beeper.png"),
	circleback: require("@/assets/plugins/circleback.png"),
	gitlab: require("@/assets/plugins/gitlab.png"),
	clickup: require("@/assets/plugins/clickup.png"),
	grafana: require("@/assets/plugins/grafana.png"),
	granola: require("@/assets/plugins/granola.png"),
	huggingface: require("@/assets/plugins/huggingface.png"),
	neon: require("@/assets/plugins/neon.png"),
	superset: require("@/assets/agents/superset.png"),
	ynab: require("@/assets/plugins/ynab.png"),
};

export function hasPluginIcon(pluginName: string): boolean {
	return (
		Object.hasOwn(PLUGIN_IMAGES, pluginName) ||
		Object.hasOwn(PLUGIN_SVGS, pluginName)
	);
}

export function PluginIcon({
	pluginName,
	size = 12,
}: {
	pluginName: string;
	size?: number;
}) {
	if (Object.hasOwn(PLUGIN_IMAGES, pluginName)) {
		return (
			<Image
				source={PLUGIN_IMAGES[pluginName]}
				style={{ width: size, height: size, borderRadius: size / 4 }}
			/>
		);
	}
	if (!Object.hasOwn(PLUGIN_SVGS, pluginName)) return null;
	const artwork = PLUGIN_SVGS[pluginName];
	return (
		<SvgXml
			color={artwork?.color ?? THEME.dark.foreground}
			height={size}
			width={size}
			xml={artwork?.xml ?? null}
		/>
	);
}
