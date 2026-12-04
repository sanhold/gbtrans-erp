'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

/** Styles proposés à l'utilisateur : ils colorent le menu latéral ET l'ensemble de l'application (thème). « nuit » est le style par défaut. */
export type StyleMenu = 'nuit' | 'blanc' | 'ciel' | 'violet';

export const STYLES_MENU: { cle: StyleMenu; libelle: string; description: string; pastille: string }[] = [
  { cle: 'nuit', libelle: 'Bleu nuit', description: 'Menu sombre, page active en azur', pastille: 'linear-gradient(135deg,#0B2A5B,#1F6FEB)' },
  { cle: 'blanc', libelle: 'Blanc et couleurs', description: 'Menu blanc, une pastille de couleur par module', pastille: 'linear-gradient(135deg,#FFFFFF,#9DC1FF 60%,#F97316)' },
  { cle: 'ciel', libelle: 'Bleu ciel', description: 'Fond bleu clair, page active en carte blanche', pastille: 'linear-gradient(135deg,#EAF2FF,#7FB0FF)' },
  { cle: 'violet', libelle: 'Violet', description: 'Couleurs de l’ancien logiciel : prune, vert-bleu, vert clair', pastille: 'linear-gradient(135deg,#6B3A7D 50%,#2B7A78 50%)' },
];

const CLE = 'gbtrans.menu.style';
const EVT = 'gbtrans:menu-style';
const lire = (): StyleMenu => {
  try {
    const v = window.localStorage.getItem(CLE);
    return v === 'blanc' || v === 'ciel' || v === 'nuit' || v === 'violet' ? v : 'nuit';
  } catch { return 'nuit'; }
};
const abonner = (cb: () => void) => {
  window.addEventListener('storage', cb);
  window.addEventListener(EVT, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(EVT, cb); };
};

/** Style du menu choisi par l'utilisateur (mémorisé dans ce navigateur), « nuit » par défaut. */
export function useStyleMenu() {
  const style = useSyncExternalStore(abonner, lire, () => 'nuit' as StyleMenu);
  useEffect(() => { document.documentElement.dataset.theme = style; }, [style]);
  const changer = useCallback((s: StyleMenu) => {
    try { window.localStorage.setItem(CLE, s); } catch { /* stockage indisponible : non bloquant */ }
    window.dispatchEvent(new Event(EVT));
  }, []);
  return { style, changer };
}
