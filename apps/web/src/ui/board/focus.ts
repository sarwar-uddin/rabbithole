import { create } from 'zustand';

/** Board focus requests from anywhere (trail strip, links to cards already on the board). */
export const useBoardFocus = create<{
  request: { id: string; n: number } | null;
  focus(id: string): void;
}>((set, get) => ({
  request: null,
  focus: (id) => set({ request: { id, n: (get().request?.n ?? 0) + 1 } }),
}));
