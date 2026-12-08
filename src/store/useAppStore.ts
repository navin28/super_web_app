import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeMode = 'dark' | 'light';

interface AppState {
  // Persisted UI preferences only (no sensitive user data or inputs)
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  pinnedToolIds: string[];

  // Volatile in-RAM UI state
  commandPaletteOpen: boolean;
  mobileSidebarOpen: boolean;
  recentToolIds: string[];

  // Actions
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  toggleSidebarCollapsed: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  togglePinnedTool: (toolId: string) => void;
  recordRecentTool: (toolId: string) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'dark',
      sidebarCollapsed: false,
      pinnedToolIds: [],
      commandPaletteOpen: false,
      mobileSidebarOpen: false,
      recentToolIds: [],

      setTheme: (theme) => set({ theme }),
      toggleTheme: () =>
        set((state) => ({
          theme: state.theme === 'dark' ? 'light' : 'dark',
        })),
      toggleSidebarCollapsed: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
      setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
      toggleCommandPalette: () =>
        set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),
      togglePinnedTool: (toolId) =>
        set((state) => {
          const exists = state.pinnedToolIds.includes(toolId);
          return {
            pinnedToolIds: exists
              ? state.pinnedToolIds.filter((id) => id !== toolId)
              : [...state.pinnedToolIds, toolId],
          };
        }),
      recordRecentTool: (toolId) =>
        set((state) => ({
          recentToolIds: [toolId, ...state.recentToolIds.filter((id) => id !== toolId)].slice(
            0,
            6
          ),
        })),
    }),
    {
      name: 'localforge-preferences',
      // Explicitly persist ONLY non-sensitive UI preferences
      partialize: (state) => ({
        theme: state.theme,
        sidebarCollapsed: state.sidebarCollapsed,
        pinnedToolIds: state.pinnedToolIds,
      }),
    }
  )
);
