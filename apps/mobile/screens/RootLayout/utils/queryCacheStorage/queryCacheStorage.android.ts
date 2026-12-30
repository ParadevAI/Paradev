import AsyncStorage from "@react-native-async-storage/async-storage";
import { cacheFiles } from "@/lib/cache-files";
import { createFileQueryCacheStorage } from "./createFileQueryCacheStorage";
import type { QueryCacheStorage } from "./queryCacheStorage.types";

// AsyncStorage on Android is SQLite: a row over the ~2 MB CursorWindow cannot
// be read back, and the whole database stops at 6 MB.
export const queryCacheStorage: QueryCacheStorage = createFileQueryCacheStorage(
	{ files: cacheFiles, legacy: AsyncStorage },
);
