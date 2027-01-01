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
	if (isExternalUrl(url)) {
		try {
			await Linking.openURL(url);
			return true;
		} catch {}
	}
	Alert.alert(i18n._(msg({ message: "Could not open link" })), url);
	return false;
}

const EXTERNAL_PROTOCOLS = ["http:", "https:", "mailto:", "tel:"];

function isExternalUrl(url: string): boolean {
	try {
		return EXTERNAL_PROTOCOLS.includes(new URL(url).protocol);
	} catch {
		return false;
	}
}
