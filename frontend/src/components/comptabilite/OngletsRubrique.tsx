'use client';

import { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { DefOnglet } from '@/lib/comptaOnglets';

/**
 * Barre d'onglets compacte d'une rubrique comptable (ordinateur uniquement) : remplace le gros titre et le
 * sous-menu du menu latéral. Les actions de la page (exercice, aide…) se placent à droite, sur la même ligne.
 */
export default function OngletsRubrique({ base, defs, actions }: { base: string; defs: DefOnglet[]; actions?: ReactNode }) {
  const pathname = usePathname() || '';
  return (
    <div className="hidden lg:flex lg:!-mt-3.5 items-center justify-between gap-3 border-b border-gray-200 dark:border-surface-700">
      <nav aria-label="Onglets" className="-mb-px flex min-w-0 gap-1 overflow-x-auto">
        {defs.map(d => {
          const actif = pathname === `${base}/${d.slug}` || pathname.startsWith(`${base}/${d.slug}/`);
          return (
            <Link key={d.slug} href={`${base}/${d.slug}`} title={d.desc} aria-current={actif ? 'page' : undefined}
              className={`whitespace-nowrap border-b-2 px-3.5 py-2 text-[13.5px] font-semibold transition-colors ${actif ? 'border-primary-600 text-primary-700 dark:border-primary-300 dark:text-white' : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`}>
              {d.libelle}
            </Link>
          );
        })}
      </nav>
      {actions && <div className="flex flex-shrink-0 items-center gap-2 pb-1">{actions}</div>}
    </div>
  );
}
