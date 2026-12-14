import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useSettings = create(
  persist((set) => ({ showFps: false, toggle: (key) => set((s) => ({ [key]: !s[key] })) }), {
    name: 'signal-lost-settings',
  }),
);
