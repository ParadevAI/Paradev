import "@/lib/intl-polyfills";
import { PortalHost } from "@rn-primitives/portal";
import type { Preview } from "@storybook/react-native";
import { I18nProvider } from "@superset/i18n/react";
import { ScrollView, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Uniwind } from "uniwind";
import "../global.css";

Uniwind.setTheme("dark");

const preview: Preview = {
	decorators: [
		(Story, context) => {
			// Screen-width components own their own margins, so the usual preview
			// padding would render them narrower than they ever are on device —
			// and every gap read off them would be wrong.
			const fullBleed = context.parameters.fullBleed === true;
			const ownsScroll = context.parameters.ownsScroll === true;
			return (
				<I18nProvider locale="en">
					<GestureHandlerRootView style={{ flex: 1 }}>
						<View className="bg-background flex-1">
							{ownsScroll ? (
								<View className="flex-1 justify-center py-6">
									<Story />
								</View>
							) : (
								<ScrollView
									alwaysBounceVertical
									className="flex-1"
									contentContainerClassName={
										fullBleed
											? "grow justify-center py-6"
											: "grow items-center justify-center gap-4 p-6"
									}
								>
									<Story />
								</ScrollView>
							)}
							<PortalHost />
						</View>
					</GestureHandlerRootView>
				</I18nProvider>
			);
		},
	],
	parameters: {},
};

export default preview;
