import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { Alert, Linking } from "react-native";

/**
 * Opens an external URL. The OS can refuse — web browsing is blockable by
 * parental controls or a management profile — so surface that instead of
 * leaving an unhandled rejection and a tap that looks dead. Resolves to
 * whether the URL opened.
 */
export async function openUrl(url: string): Promise<boolean> {
	if (hasProtocol(url, EXTERNAL_PROTOCOLS)) {
		try {
			await Linking.openURL(url);
			return true;
		} catch {}
	}
	Alert.alert(i18n._(msg({ message: "Could not open link" })), url);
	return false;
}

const WEB_PROTOCOLS = ["http:", "https:"];
const EXTERNAL_PROTOCOLS = [...WEB_PROTOCOLS, "mailto:", "tel:"];

export function isWebUrl(url: string): boolean {
	return hasProtocol(url, WEB_PROTOCOLS);
}

function hasProtocol(url: string, protocols: string[]): boolean {
	try {
		return protocols.includes(new URL(url).protocol);
	} catch {
		return false;
	}
}
