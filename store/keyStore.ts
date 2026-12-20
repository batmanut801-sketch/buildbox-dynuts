import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { create } from "zustand";

const KEY = "dylix.github-key";
const native = Platform.OS !== "web";

interface KeyState {
  token: string | null;
  loaded: boolean;
  load: () => Promise<void>;
  save: (token: string) => Promise<void>;
  clear: () => Promise<void>;
}

export const useKeyStore = create<KeyState>((set) => ({
  token: null,
  loaded: false,
  load: async () => {
    try {
      const t = native ? await SecureStore.getItemAsync(KEY) : await AsyncStorage.getItem(KEY);
      set({ token: t || null, loaded: true });
    } catch (e) {
      console.error("Could not read the GitHub key", e);
      set({ loaded: true });
    }
  },
  save: async (token) => {
    if (native) await SecureStore.setItemAsync(KEY, token);
    else await AsyncStorage.setItem(KEY, token);
    set({ token });
  },
  clear: async () => {
    if (native) await SecureStore.deleteItemAsync(KEY);
    else await AsyncStorage.removeItem(KEY);
    set({ token: null });
  },
}));
