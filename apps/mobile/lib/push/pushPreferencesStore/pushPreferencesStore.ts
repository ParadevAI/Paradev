import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface PushPreferencesStore {
	/** Null until the user is asked, or finds the toggle first. */
	wanted: boolean | null;
	/** Names this install to the API. */
	deviceId: string;
	/** The API may hold this phone's token, so turning push off has work to do. */
	registered: boolean;
	hasHydrated: boolean;
	setWanted: (wanted: boolean) => void;
	setRegistered: (registered: boolean) => void;
}

export const usePushPreferencesStore = create<PushPreferencesStore>()(
	persist(
		(set) => ({
			wanted: null,
			deviceId: randomUUID(),
			registered: false,
			hasHydrated: false,
			setWanted: (wanted) => set({ wanted }),
			setRegistered: (registered) => set({ registered }),
		}),
		{
			name: "push-preferences-v1",
			storage: createJSONStorage(() => AsyncStorage),
			partialize: ({ wanted, deviceId, registered }) => ({
				wanted,
				deviceId,
				registered,
			}),
			onRehydrateStorage: () => () =>
				usePushPreferencesStore.setState({ hasHydrated: true }),
		},
	),
);
