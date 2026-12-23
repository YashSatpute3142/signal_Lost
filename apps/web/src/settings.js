import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useSettings = create(
  persist(
    (set) => ({
      showFps: false,
      sound: true, // all game sounds on or off
      volume: 0.7, // 0 to 1
      reduceMotion: false, // no flashing alarm, no screen movement, no animated menu
      toggle: (key) => set((s) => ({ [key]: !s[key] })),
      set: (values) => set(values),
    }),
    { name: 'signal-lost-settings' },
  ),
);

// The player's choice, or the operating system's "reduce motion" setting.
export const reducedMotion = () => useSettings.getState().reduceMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
