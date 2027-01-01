import { useLingui } from "@lingui/react/macro";
import { Stack } from "expo-router";
import { VisibleScreens } from "@/lib/navigation";

export default function NewSessionLayout() {
	const { t } = useLingui();

	return (
		<Stack
			layout={({ state, descriptors, children }) => (
				<VisibleScreens state={state} descriptors={descriptors}>
					{children}
				</VisibleScreens>
			)}
			screenOptions={{
				headerBackButtonDisplayMode: "minimal",
				headerShadowVisible: false,
			}}
		>
			<Stack.Screen
				name="branch"
				options={{
					title: t({ message: "Branch" }),
				}}
			/>
			<Stack.Screen
				name="cloud-settings"
				options={{
					title: t({ message: "Cloud settings" }),
				}}
			/>
			<Stack.Screen
				name="agent"
				options={{
					title: t({ message: "Agent" }),
				}}
			/>
			<Stack.Screen
				name="model"
				options={{
					title: t({ message: "Model" }),
				}}
			/>
			<Stack.Screen name="model-group" />
			<Stack.Screen
				name="permissions"
				options={{
					title: t({ message: "Permissions" }),
				}}
			/>
			<Stack.Screen
				name="place"
				options={{
					title: t({ message: "Run on" }),
				}}
			/>
			<Stack.Screen
				name="project"
				options={{
					title: t({ message: "Project" }),
				}}
			/>
			<Stack.Screen
				name="environment"
				options={{
					title: t({
						message: "Environment",
					}),
				}}
			/>
		</Stack>
	);
}
