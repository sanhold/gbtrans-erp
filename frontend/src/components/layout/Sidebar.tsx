'use client';

import { useEffect, useState, useSyncExternalStore, useCallback, type CSSProperties } from 'react';
import { useStyleMenu } from '@/lib/styleMenu';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { clsx } from 'clsx';
import { useAuthStore } from '@/stores/authStore';
import { dashboardApi } from '@/lib/api';
import { useCachedFetch, TTL } from '@/lib/cache';
import { getRequiredModule } from '@/lib/permissions';
import { BASE_AUTO, BASE_FNE, BASE_REEL, ONGLETS_AUTO, ONGLETS_FNE, ONGLETS_REEL, sousMenu } from '@/lib/comptaOnglets';

export interface NavItem {
  name: string;
  href: string;
  icon: string;
  badgeKey?: 'dossiers' | 'courriers';
  activite?: 'TRANSIT' | 'TRANSPORT';
  /** Page de repli quand le profil n'a pas accès à `href` (ex : l'agent qui n'a que « Mes dotations »). */
  repli?: string;
  /** Pages regroupées sous cette entrée (onglets) : elles activent l'entrée et sont cherchables. */
  sous?: { name: string; href: string }[];
  /** Affiche les pages `sous` comme sous-menu, dès que l'on est dans cette rubrique. */
  sousVisible?: boolean;
}

const CLE_GROUPES_OUVERTS = 'gbtrans.menu.groupesOuverts';
const EVT_GROUPES = 'gbtrans:menu-groupes';
function lireGroupesOuverts(): string {
  try { return window.localStorage.getItem(CLE_GROUPES_OUVERTS) || '[]'; } catch { return '[]'; }
}
function abonnerGroupes(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(EVT_GROUPES, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(EVT_GROUPES, cb); };
}
function ecrireGroupesOuverts(liste: string[]) {
  try { window.localStorage.setItem(CLE_GROUPES_OUVERTS, JSON.stringify(liste)); } catch { /* stockage indisponible : non bloquant */ }
  window.dispatchEvent(new Event(EVT_GROUPES));
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    title: 'Général',
    items: [
      { name: 'Accueil', href: '/dashboard', icon: 'M4 4h6l2 2h8v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z' },
      { name: 'Direction', href: '/direction', icon: 'M3 3v18h18M7 15l4-4 3 3 5-6' },
    ],
  },
  {
    title: 'Opérations',
    items: [
      { name: 'Dossiers', href: '/dossiers', icon: 'M4 4h6l2 2h8v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', badgeKey: 'dossiers', activite: 'TRANSIT' },
      { name: 'Suivi des dossiers', href: '/dossiers/suivi', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-5 9l2 2 4-4', activite: 'TRANSIT' },
      { name: 'Gestion AT', href: '/at', icon: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z', activite: 'TRANSIT' },
      { name: 'Gestion Caution', href: '/cautions', icon: 'M12 2l8 4v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6z', activite: 'TRANSIT' },
      { name: 'Courrier', href: '/courriers', icon: 'M2 7l10 6 10-6M2 4h20v16H2z', badgeKey: 'courriers' },
      { name: 'Archives numériques', href: '/archives', icon: 'M3 4h18v4H3zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4' },
    ],
  },
  {
    title: 'Transport',
    items: [
      { name: 'Devis', href: '/transport/devis', icon: 'M9 12h6m-6 4h6m-7 5h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2.5L13 3H9.5L8.5 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2z', activite: 'TRANSPORT' },
      { name: 'Véhicules', href: '/transport/vehicules', icon: 'M3 13l1.5-4.5A2 2 0 0 1 6.4 7h11.2a2 2 0 0 1 1.9 1.5L21 13M5 13h14v5a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H8v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-5z', activite: 'TRANSPORT' },
      { name: 'Chauffeurs', href: '/transport/chauffeurs', icon: 'M12 8a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-4 4-6 8-6s8 2 8 6', activite: 'TRANSPORT' },
      { name: 'Courses', href: '/transport/courses', icon: 'M9 20l-5.447-2.724A1 1 0 0 1 3 16.382V5.618a1 1 0 0 1 1.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0 0 21 18.382V7.618a1 1 0 0 0-.553-.894L15 4m0 13V4m0 0L9 7', activite: 'TRANSPORT' },
      { name: 'Maintenance', href: '/transport/maintenance', icon: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z', activite: 'TRANSPORT' },
      { name: 'Statistiques', href: '/transport/statistiques', icon: 'M3 3v18h18M7 14l4-4 3 3 5-6', activite: 'TRANSPORT' },
    ],
  },
  {
    title: 'Commercial',
    items: [
      { name: 'Offres', href: '/offres', icon: 'M6 4h12v16l-6-3-6 3z' },
      { name: 'Proforma', href: '/proformas', icon: 'M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM14 2v5h5M8 13h8M8 17h5' },
      { name: 'Facturation', href: '/facturation', icon: 'M9 14l6-6M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z' },
      { name: 'Facturation Fournisseur', href: '/facturation-fournisseurs', icon: 'M9 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c0-3.5 3-5 7-5s7 1.5 7 5M18 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm-1 6c3 .4 5 1.8 5 5' },
      { name: 'Clients', href: '/clients', icon: 'M12 8a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-4 4-6 8-6s8 2 8 6' },
      { name: 'Prospects', href: '/prospects', icon: 'M18 9v6m3-3h-6M7 8a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM1 20c0-3.5 3-5 6-5s6 1.5 6 5' },
      { name: 'Fournisseurs', href: '/fournisseurs', icon: 'M9 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c0-3.5 3-5 7-5s7 1.5 7 5M18 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm-1 6c3 .4 5 1.8 5 5' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { name: 'Comptes', href: '/finance', icon: 'M12 7v10M9.5 9.5c0-1 1-1.5 2.5-1.5s2.5.7 2.5 1.8c0 2.2-5 1.3-5 3.6 0 1.1 1 1.8 2.5 1.8s2.5-.6 2.5-1.6M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z' },
      { name: 'Transactions', href: '/transactions', icon: 'M3 17l6-6 4 4 8-8M21 7v5h-5' },
      { name: 'Dotations', href: '/finance/dotation', repli: '/mes-dotations', icon: 'M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6M12 1v22', sous: [{ name: 'Dotations à valider', href: '/finance/justificatifs' }, { name: 'Mes dotations', href: '/mes-dotations' }] },
      { name: 'État Facturation Dossier', href: '/finance/etat-facturation-dossier', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-5 9l2 2 4-4' },
    ],
  },
  {
    title: 'Comptabilité',
    items: [
      { name: 'Plan comptable', href: '/comptabilite/plan-comptable', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
      { name: 'Compta Auto', href: '/comptabilite/compta-auto', icon: 'M13 10V3L4 14h7v7l9-11h-7z', sous: sousMenu(BASE_AUTO, ONGLETS_AUTO) },
      { name: 'Facture FNE Comptabilité', href: '/comptabilite/facture-fne', icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z', sous: sousMenu(BASE_FNE, ONGLETS_FNE) },
      { name: 'Compta Manuelle', href: '/compta-reel', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-5 9l2 2 4-4', sous: sousMenu(BASE_REEL, ONGLETS_REEL) },
    ],
  },
  {
    title: 'RH & Paie',
    items: [
      { name: 'Employés', href: '/rh/employes', icon: 'M12 8a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-4 4-6 8-6s8 2 8 6' },
      { name: 'Paie', href: '/rh/paie', icon: 'M3 7h18v12H3zM3 7l2-4h14l2 4M9 12h6' },
    ],
  },
];

interface SidebarProps {
  open?: boolean;
  onClose?: () => void;
  /** Mode réduit (icônes seules) sur ordinateur. */
  collapsed?: boolean;
}

/** Pictogramme de menu (défini hors du composant pour ne pas être recréé à chaque rendu). */
const Icon = ({ d }: { d: string }) => (
  <span className="m-ico flex-shrink-0">
    <svg aria-hidden="true" className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  </span>
);

export default function Sidebar({ open = false, onClose = () => {}, collapsed = false }: SidebarProps) {
  const pathname = usePathname();
  const { style: styleMenu } = useStyleMenu();
  const router = useRouter();
  const { user, logout, hasPermission } = useAuthStore();
  const [badges, setBadges] = useState<{ dossiers?: number; courriers?: number }>({});
  // Rubriques à sous-menu (Compta Auto, Compta Manuelle) dépliées : on voit toutes les pages d'un coup d'œil, sans quitter le menu.
  const [sousOuverts, setSousOuverts] = useState<string[]>([]);
  const basculerSous = (href: string) => setSousOuverts((l) => (l.includes(href) ? l.filter((h) => h !== href) : [...l, href]));
  // Groupes dépliés (mémorisés). Par défaut, tout le menu est regroupé (replié) ; seul le groupe de la page en cours s'ouvre.
  const ouvertsBrut = useSyncExternalStore(abonnerGroupes, lireGroupesOuverts, () => '[]');
  const ouverts: string[] = (() => { try { const v = JSON.parse(ouvertsBrut); return Array.isArray(v) ? v : []; } catch { return []; } })();
  const basculerGroupe = useCallback((titre: string) => {
    const actuels: string[] = (() => { try { const v = JSON.parse(lireGroupesOuverts()); return Array.isArray(v) ? v : []; } catch { return []; } })();
    ecrireGroupesOuverts(actuels.includes(titre) ? actuels.filter((t) => t !== titre) : [...actuels, titre]);
  }, []);

  const isItemActive = (href: string, sous?: { href: string }[]) => {
    if (sous?.some((x) => pathname === x.href || pathname?.startsWith(x.href + '/'))) return true;
    if (pathname === href) return true;
    if (!pathname?.startsWith(href + '/')) return false;
    // un autre élément du menu, plus spécifique, correspond-il mieux ?
    return !navGroups.some((g) => g.items.some((i) => i.href.length > href.length && (pathname === i.href || pathname.startsWith(i.href + '/'))));
  };

  const { data: badgeStats } = useCachedFetch(`dashboard:stats:${new Date().getFullYear()}`, () => dashboardApi.stats(new Date().getFullYear()), TTL.normal);
  useEffect(() => {
    const d = badgeStats?.data?.data;
    if (d) setBadges({ dossiers: d.totalDossiers, courriers: d.totalCourriers });
  }, [badgeStats]);

  // Quand on change de page, le groupe qui la contient se déplie s'il était replié.
  useEffect(() => {
    const groupe = navGroups.find((g) => g.items.some((i) =>
      pathname === i.href || pathname?.startsWith(i.href + '/') || i.sous?.some((x) => pathname === x.href || pathname?.startsWith(x.href + '/'))));
    if (!groupe) return;
    const actuels: string[] = (() => { try { const v = JSON.parse(lireGroupesOuverts()); return Array.isArray(v) ? v : []; } catch { return []; } })();
    if (!actuels.includes(groupe.title)) ecrireGroupesOuverts([...actuels, groupe.title]);
  }, [pathname]);

  useEffect(() => {
    const dedans = navGroups.flatMap((g) => g.items).filter((i) => i.sousVisible && i.sous?.some((x) => pathname === x.href || pathname?.startsWith(x.href + '/'))).map((i) => i.href);
    if (dedans.length) setSousOuverts((l) => Array.from(new Set([...l, ...dedans])));
  }, [pathname]);

  const handleLogout = async () => {
    await logout();
    router.push('/auth/login');
  };

  const linkCls = (active: boolean) => clsx(
    collapsed && 'lg:justify-center lg:px-0 lg:mx-2',
    'm-it flex items-center gap-3 mx-3 px-3 min-h-[44px] lg:min-h-[38px] rounded-lg text-[13.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
    active
      ? 'bg-primary-600 dark:bg-primary-500/40 text-white font-semibold'
      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-surface-700 hover:text-gray-900 dark:hover:text-white'
  );
  const titleCls = clsx(collapsed && 'lg:hidden', 'm-t px-6 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-400 dark:text-gray-500');
  // Une couleur par entrée de menu (utilisée par le style « Blanc et couleurs »)
  const PALETTE = ['#1F6FEB', '#0EA5E9', '#F97316', '#16A34A', '#7C3AED', '#64748B'];
  const teinte = (i: number) => ({ '--c': PALETTE[i % PALETTE.length] } as CSSProperties);

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden animate-fade-in"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        data-menu={styleMenu}
        className={clsx(
          'menu-lateral',
          collapsed ? 'lg:w-[72px]' : 'lg:w-[250px] xl:w-[260px]',
          'fixed inset-y-0 left-0 z-50 w-[280px] max-w-[85vw] flex-shrink-0 bg-white dark:bg-surface-800 border-r border-gray-200 dark:border-surface-700 text-gray-700 dark:text-gray-200 flex flex-col overflow-y-auto',
          'transform transition-transform duration-200 ease-out',
          'lg:max-w-none lg:static lg:z-auto lg:translate-x-0 lg:sticky lg:top-14 lg:h-[calc(100vh-56px)]',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Fermeture (mobile) */}
        <div className="lg:hidden flex items-center justify-between px-4 h-14 bg-primary-600 text-white flex-shrink-0">
          <span className="font-display font-extrabold text-[17px]">GBTrans</span>
          <button onClick={onClose} aria-label="Fermer le menu" className="w-11 h-11 rounded-md hover:bg-white/10 flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70" title="Fermer le menu">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

      {/* Navigation */}
      <nav aria-label="Navigation principale" className="flex-1 pb-2">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (item.activite === 'TRANSIT' && user?.societe?.activiteTransit === false) return false;
            if (item.activite === 'TRANSPORT' && user?.societe?.activiteTransport !== true) return false;
            const requiredModule = getRequiredModule(item.href);
            return !requiredModule || hasPermission(`${requiredModule}:LIRE`) || !!item.repli;
          });
          if (visibleItems.length === 0) return null;

          // En mode réduit (icônes seules) il n'y a pas de titres : tout reste visible.
          const pliable = visibleItems.length > 1;
          const replie = !collapsed && pliable && !ouverts.includes(group.title);
          const idListe = `menu-groupe-${group.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

          return (
          <div key={group.title}>
            {pliable ? (
              <button
                type="button"
                onClick={() => basculerGroupe(group.title)}
                aria-expanded={!replie}
                aria-controls={idListe}
                className={clsx(titleCls, 'w-full flex items-center justify-between text-left hover:text-gray-600 dark:hover:text-gray-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded')}
              >
                <span>{group.title}</span>
                <span className="flex items-center gap-1.5">
                  {replie && <span className="text-[10px] font-medium normal-case tracking-normal text-gray-400">{visibleItems.length}</span>}
                  <svg aria-hidden="true" className={clsx('w-3.5 h-3.5 transition-transform duration-150', replie ? '-rotate-90' : 'rotate-0')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
                </span>
              </button>
            ) : (
              <div className={titleCls}>{group.title}</div>
            )}
            <div id={idListe} hidden={replie}>
            {visibleItems.map((item, idx) => {
              const moduleItem = getRequiredModule(item.href);
              const cible = item.repli && moduleItem && !hasPermission(`${moduleItem}:LIRE`) ? item.repli : item.href;
              const isActive = isItemActive(cible, item.sous);
              const badge = item.badgeKey ? badges[item.badgeKey] : undefined;

              const dansSous = !!item.sousVisible && !!item.sous?.some((x) => pathname === x.href || pathname?.startsWith(x.href + '/'));
              const accordeon = !!item.sousVisible && !!item.sous && !collapsed;
              const ouvert = accordeon && sousOuverts.includes(item.href);
              const afficherSous = ouvert;
              const contenuLien = (
                <>
                  <Icon d={item.icon} />
                  <span className={clsx('truncate', collapsed && 'lg:hidden')}>{item.name}</span>
                  {accordeon && (
                    <svg aria-hidden="true" className={clsx('ml-auto w-4 h-4 flex-shrink-0 transition-transform duration-150', ouvert ? 'rotate-180' : 'rotate-0')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
                  )}
                  {!!badge && (
                    <span className={clsx(collapsed && 'lg:hidden', 'm-badge ml-auto bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200 text-[11px] font-semibold px-2 py-0.5 rounded-full')}>
                      {badge}
                    </span>
                  )}
                </>
              );
              return (
                <div key={item.href}>
                {accordeon ? (
                  <>
                    {/* Téléphone : un simple lien. Les pages de la rubrique s'affichent en haut de la page elle-même. */}
                    <div className="lg:hidden">
                      <Link href={cible} onClick={onClose} aria-current={isActive ? 'page' : undefined} className={linkCls(isActive)} style={teinte(idx)}>
                        <Icon d={item.icon} />
                        <span className="truncate">{item.name}</span>
                      </Link>
                    </div>
                    {/* Ordinateur : la rubrique se déplie dans le menu. */}
                    <div className="hidden lg:block">
                      <button
                        type="button"
                        onClick={() => basculerSous(item.href)}
                        aria-expanded={ouvert}
                        className={clsx(linkCls(false), 'w-[calc(100%-1.5rem)] text-left', dansSous && 'font-semibold')}
                        style={teinte(idx)}
                      >
                        {contenuLien}
                      </button>
                    </div>
                  </>
                ) : (
                  <Link
                    href={cible}
                    onClick={onClose}
                    aria-current={isActive ? 'page' : undefined}
                    title={collapsed ? item.name : undefined}
                    className={linkCls(isActive)}
                    style={teinte(idx)}
                  >
                    {contenuLien}
                  </Link>
                )}
                {afficherSous && (
                  <div role="group" aria-label={item.name} className="hidden lg:block my-0.5 space-y-0.5">
                    {item.sous!.map((x) => {
                      const actif = pathname === x.href || pathname?.startsWith(x.href + '/');
                      return (
                        <Link
                          key={x.href}
                          href={x.href}
                          onClick={onClose}
                          aria-current={actif ? 'page' : undefined}
                          className={clsx('m-it flex items-center ml-[38px] mr-3 pl-3 pr-2 min-h-[38px] lg:min-h-[32px] rounded-lg text-[13px] border-l border-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500', actif ? 'font-semibold' : 'opacity-90')}
                        >
                          <span className="truncate">{x.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
                </div>
              );
            })}
            </div>
          </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="m-foot mt-auto pb-3 border-t border-gray-200 dark:border-surface-700">
        {hasPermission('PARAMETRES:LIRE') && (
          <>
            <div className={titleCls}>Configuration</div>
            <Link href="/parametres" onClick={onClose} aria-current={isItemActive('/parametres') ? 'page' : undefined} title={collapsed ? 'Paramètres' : undefined} className={linkCls(isItemActive('/parametres'))} style={teinte(5)}>
              <Icon d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              <span className={clsx(collapsed && 'lg:hidden')}>Paramètres</span>
            </Link>
          </>
        )}
        <button
          onClick={handleLogout}
          title={collapsed ? 'Déconnexion' : undefined}
          className={clsx(collapsed && 'lg:justify-center lg:px-0', 'flex items-center gap-3 mx-3 px-3 min-h-[44px] lg:min-h-[38px] w-[calc(100%-1.5rem)] m-out rounded-lg text-left text-[13.5px] text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400')}
        >
          <svg aria-hidden="true" className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
          <span className={clsx(collapsed && 'lg:hidden')}>Déconnexion</span>
        </button>
      </div>
      </aside>
    </>
  );
}
