import { useSyncExternalStore } from 'react';

/**
 * App GamePro: um só app para Insights, Academy, Lobby e conta, em https://id.gamepro.gg/app.
 * O script de index.html (id.gamepro.gg/assets/app.js) cuida do convite (a cada 2 dias, por 30 dias) e da
 * instalação; aqui fica só o item do menu.
 * `available`: mostrar "Instalar App"; `installed`: esconder; `inside`: dentro do app, vira "Trocar de área".
 */
export type AppState = 'unknown' | 'available' | 'installed' | 'inside';
declare global {
  interface Window {
    GameProApp?: { state: AppState; act: () => Promise<void> };
  }
}

const subscribe = (listener: () => void) => {
  window.addEventListener('gamepro-app', listener);
  return () => window.removeEventListener('gamepro-app', listener);
};
export const useGameProApp = (): AppState =>
  useSyncExternalStore(
    subscribe,
    () => window.GameProApp?.state ?? 'unknown',
    () => 'unknown',
  );
export const openGameProApp = () => void window.GameProApp?.act();
