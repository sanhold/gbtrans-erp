'use client';

import { useEffect, useState } from 'react';
import { facturesApi } from '@/lib/api';

const fmt = (n: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(n || 0));

interface Props {
  dossierId: string;
  /** Facture en cours de modification : ses dépenses déjà associées restent cochables. */
  factureId?: string;
  selection: string[];
  onChange: (ids: string[]) => void;
}

/**
 * Dépenses saisies sur le dossier et pas encore associées à une facture. Cocher une dépense l'associe à la facture
 * (justification), sans l'ajouter aux lignes ni au montant. Les dépenses non cochées restent proposées pour la facture suivante.
 */
export default function DepensesAssociees({ dossierId, factureId, selection, onChange }: Props) {
  const [liste, setListe] = useState<any[] | null>(null);

  useEffect(() => {
    let annule = false;
    setListe(null);
    facturesApi.depensesDisponibles(dossierId, factureId)
      .then(r => { if (!annule) setListe(r.data.data || []); })
      .catch(() => { if (!annule) setListe([]); });
    return () => { annule = true; };
  }, [dossierId, factureId]);

  if (liste === null) return <div className="p-4 text-sm text-gray-400">Chargement des dépenses du dossier…</div>;
  if (liste.length === 0) return <div className="p-4 text-sm text-gray-500">Aucune dépense disponible sur ce dossier : toutes sont déjà associées à une facture, ou aucune n&apos;a été saisie.</div>;

  const toutes = liste.every(d => selection.includes(d.id));
  const basculer = (id: string) => onChange(selection.includes(id) ? selection.filter(x => x !== id) : [...selection, id]);
  const total = liste.filter(d => selection.includes(d.id)).reduce((s, d) => s + Number(d.montant), 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
        <label className="inline-flex items-center gap-2 font-medium">
          <input type="checkbox" checked={toutes} onChange={() => onChange(toutes ? [] : liste.map(d => d.id))} />
          Tout associer
        </label>
        <span className="text-gray-500">{selection.length} / {liste.length} associée(s) · <b className="tabular-nums text-gray-800 dark:text-gray-100">{fmt(total)} F</b></span>
      </div>
      <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto border-t border-gray-100 dark:divide-surface-700 dark:border-surface-700">
        {liste.map(d => (
          <li key={d.id}>
            <label className="flex cursor-pointer items-center gap-3 px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-surface-700">
              <input type="checkbox" checked={selection.includes(d.id)} onChange={() => basculer(d.id)} />
              <span className="w-44 flex-shrink-0 truncate font-mono text-xs text-gray-500">{d.numero}</span>
              <span className="hidden w-24 flex-shrink-0 text-xs text-gray-500 sm:block">{new Date(d.dateDepense).toLocaleDateString('fr-FR')}</span>
              <span className="w-32 flex-shrink-0 truncate text-xs font-semibold">{d.categorie}</span>
              <span className="min-w-0 flex-1 truncate text-gray-600 dark:text-gray-300">{d.designation}</span>
              <span className="flex-shrink-0 font-mono tabular-nums">{fmt(Number(d.montant))} F</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
