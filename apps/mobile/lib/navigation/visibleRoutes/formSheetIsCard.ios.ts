import { Platform } from "react-native";

export const formSheetIsCard = Platform.OS === "ios" && Platform.isPad;
