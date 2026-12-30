import { mock } from "bun:test";
import type { ReactNode } from "react";

interface NativeProps {
	children?: ReactNode;
	accessibilityLabel?: string;
	disabled?: boolean;
	onPress?: () => void;
}

export const alerts: string[][] = [];

const Box = ({ children }: NativeProps) => <div>{children}</div>;
const Nothing = () => null;

const reactNative = {
	ActivityIndicator: () => <div role="progressbar" />,
	Alert: {
		alert: (...args: unknown[]) =>
			alerts.push(args.filter((arg) => typeof arg === "string")),
	},
	AppState: { addEventListener: () => ({ remove: () => {} }) },
	Platform: {
		OS: "ios",
		select: (choices: Record<string, unknown>) =>
			choices.ios ?? choices.native ?? choices.default,
	},
	Pressable: ({
		children,
		accessibilityLabel,
		disabled,
		onPress,
	}: NativeProps) => (
		<button
			type="button"
			aria-label={accessibilityLabel}
			disabled={disabled}
			onClick={onPress}
		>
			{children}
		</button>
	),
	ScrollView: Box,
	StyleSheet: { create: (styles: unknown) => styles },
	Text: ({ children }: NativeProps) => <span>{children}</span>,
	TextInput: Nothing,
	View: Box,
	useWindowDimensions: () => ({ width: 402, height: 874 }),
};

const HeaderToolbar = Object.assign(() => null, {
	Button: Nothing,
	Menu: Nothing,
	MenuAction: Nothing,
});
const routeParams = () => ({ slug: "retention-review" });

const text = ({ message }: { message: string }) => message;

/** Stands in for the native modules that bun cannot load, so a screen renders into the DOM of `registerDom`. */
export function mockNative(modules: Record<string, object> = {}): void {
	alerts.length = 0;
	const leaves: Record<string, object> = {
		"react-native": reactNative,
		"@lingui/react/macro": {
			Plural: Nothing,
			Trans: ({ children }: NativeProps) => children,
			useLingui: () => ({ t: text }),
		},
		"@/lib/navigation": { contentScrollsUnderHeader: true, HeaderToolbar },
		"@rn-primitives/slot": { Slot: Box },
		"expo-clipboard": { setStringAsync: async () => true },
		"expo-haptics": { impactAsync: async () => {} },
		"expo-image": { Image: Nothing },
		"expo-network": {
			addNetworkStateListener: () => {},
			getNetworkStateAsync: async () => ({}),
		},
		"expo-router": {
			useFocusEffect: () => {},
			useGlobalSearchParams: routeParams,
			useLocalSearchParams: routeParams,
			useRouter: () => ({ back: () => {}, push: () => {} }),
		},
		"expo-router/react-navigation": {
			DarkTheme: { colors: {} },
			DefaultTheme: { colors: {} },
			useHeaderHeight: () => 0,
		},
		"expo-web-browser": { openBrowserAsync: async () => ({ type: "cancel" }) },
		"react-native-svg": { default: Nothing },
		uniwind: {
			useUniwind: () => ({ theme: "dark" }),
			withUniwind: () => Nothing,
		},
		...modules,
	};
	for (const [name, exports] of Object.entries(leaves)) {
		mock.module(name, () => exports);
	}
}
