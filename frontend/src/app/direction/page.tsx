'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppLayout from '@/components/layout/AppLayout';
import PageHeader from '@/components/ui/PageHeader';
import ChampRecherche from '@/components/ui/ChampRecherche';
import { directionApi } from '@/lib/api';
import { fmt } from '@/lib/format';

const MOIS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
const GRAVITE: Record<string, { label: string; classe: string }> = {
  critique: { label: 'Critique', classe: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  attention: { label: 'À surveiller', classe: 'bg-amber-100 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200' },
  info: { label: 'À traiter', classe: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' },
};
const STATUTS_DOSSIER: Record<string, string> = { NOUVEAU: 'Nouveaux', EN_COURS: 'En cours', TERMINE: 'Terminés', ANNULE: 'Annulés', ARCHIVE: 'Archivés' };

function Carte({ titre, children, className = '' }: { titre: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-surface-100 bg-white p-4 shadow-sm dark:border-surface-700 dark:bg-surface-800 ${className}`}>
      <h2 className="mb-3 text-[13px] font-extrabold uppercase tracking-wide text-gray-500 dark:text-gray-400">{titre}</h2>
      {children}
    </section>
  );
}

function Kpi({ label, valeur, sous, ton }: { label: string; valeur: string; sous?: string; ton?: 'rouge' | 'vert' | 'ambre' }) {
  const couleur = ton === 'rouge' ? 'text-red-600 dark:text-red-400' : ton === 'vert' ? 'text-emerald-600 dark:text-emerald-400' : ton === 'ambre' ? 'text-amber-600 dark:text-amber-300' : 'text-gray-900 dark:text-white';
  return (
    <div className="min-w-0">
      <p className="truncate text-[11px] font-semibold text-gray-500 dark:text-gray-400">{label}</p>
      <p className={`font-mono text-lg font-extrabold leading-tight sm:text-xl ${couleur}`}>{valeur}</p>
      {sous && <p className="text-[11px] text-gray-400">{sous}</p>}
    </div>
  );
}

export default function DirectionPage() {
  const anneeCourante = new Date().getFullYear();
  const [annee, setAnnee] = useState(anneeCourante);
  const [data, setData] = useState<any>(null);
  const [erreur, setErreur] = useState('');
  const [chargement, setChargement] = useState(true);
  const [search, setSearch] = useState('');
  const [mois, setMois] = useState<number | undefined>();
  const [page, setPage] = useState(1);
  const [liste, setListe] = useState<{ lignes: any[]; total: number; pages: number; totaux?: any }>({ lignes: [], total: 0, pages: 1 });

  useEffect(() => {
    setChargement(true); setErreur('');
    directionApi.synthese(annee)
      .then(r => setData(r.data.data))
      .catch(e => setErreur(e?.response?.status === 403 ? 'Cette page est réservée aux profils autorisés à voir les montants.' : 'Impossible de charger la synthèse.'))
      .finally(() => setChargement(false));
  }, [annee]);

  useEffect(() => {
    directionApi.facturesNormalisees({ annee, mois, search: search || undefined, page, limit: 8 })
      .then(r => setListe(r.data.data))
      .catch(() => setListe({ lignes: [], total: 0, pages: 1 }));
  }, [annee, mois, search, page]);

  const maxTva = Math.max(1, ...(data?.tva.parMois || []).map((m: any) => m.tvaFne + m.tvaAutres));

  return (
    <AppLayout>
      <PageHeader
        titre="Direction"
        sousTitre="Synthèse de tous les secteurs et points à corriger"
        icone="M3 3v18h18M7 15l4-4 3 3 5-6"
        actions={
          <select value={annee} onChange={e => { setAnnee(Number(e.target.value)); setMois(undefined); setPage(1); }} aria-label="Année" className="rounded-lg border border-surface-200 bg-white px-3 py-2 text-sm font-semibold dark:border-surface-600 dark:bg-surface-800 dark:text-white">
            {Array.from({ length: 6 }, (_, i) => anneeCourante - i).map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        }
      />

      {erreur && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{erreur}</div>}
      {chargement && !data && !erreur && <p className="p-6 text-sm text-gray-500">Chargement de la synthèse…</p>}

      {data && (
        <div className="space-y-4">
          {/* À corriger */}
          <Carte titre={`À corriger (${data.anomalies.length})`}>
            {data.anomalies.length === 0 ? <p className="text-sm text-emerald-600">Aucune anomalie détectée. 👍</p> : (
              <ul className="divide-y divide-surface-100 dark:divide-surface-700">
                {data.anomalies.map((a: any) => (
                  <li key={a.cle}>
                    <Link href={a.lien} className="flex items-center gap-3 py-2.5 hover:bg-surface-50 dark:hover:bg-surface-700/40">
                      <span className={`flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold ${GRAVITE[a.gravite].classe}`}>{GRAVITE[a.gravite].label}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold text-gray-900 dark:text-white">{a.libelle}</span>
                        <span className="block truncate text-[11px] text-gray-500 dark:text-gray-400">{a.secteur} · {a.detail}</span>
                      </span>
                      <span className="flex-shrink-0 text-right">
                        <span className="block font-mono text-sm font-extrabold text-gray-900 dark:text-white">{a.nombre}</span>
                        {a.montant ? <span className="block font-mono text-[11px] text-gray-500">{fmt(a.montant)} F</span> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Carte>

          {/* Facturation & trésorerie */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Carte titre={`Facturation ${annee}`} className="lg:col-span-2">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Kpi label="Factures" valeur={String(data.facturation.nb)} />
                <Kpi label="CA HT" valeur={`${fmt(data.facturation.ht)} F`} />
                <Kpi label="Encaissé" valeur={`${fmt(data.facturation.encaisse)} F`} ton="vert" sous={`${data.facturation.tauxRecouvrement} % du TTC`} />
                <Kpi label="Reste à encaisser" valeur={`${fmt(data.facturation.reste)} F`} ton={data.facturation.reste > 0 ? 'ambre' : undefined} />
              </div>
              <h3 className="mb-1.5 mt-4 text-[11px] font-bold text-gray-500">Balance âgée des créances (toutes années)</h3>
              <div className="grid grid-cols-5 gap-2 text-center">
                {[['Non échu', 'non_echu'], ['0-30 j', 'j0_30'], ['31-60 j', 'j31_60'], ['61-90 j', 'j61_90'], ['+90 j', 'plus_90']].map(([l, k]) => (
                  <div key={k} className={`rounded-lg p-2 ${k === 'plus_90' && data.facturation.balance[k] > 0 ? 'bg-red-50 dark:bg-red-500/10' : 'bg-surface-50 dark:bg-surface-700/40'}`}>
                    <p className="text-[10px] font-semibold text-gray-500">{l}</p>
                    <p className="font-mono text-[11px] font-extrabold text-gray-900 dark:text-white sm:text-xs">{fmt(data.facturation.balance[k])}</p>
                  </div>
                ))}
              </div>
              {data.facturation.topDebiteurs.length > 0 && (
                <ul className="mt-3 space-y-1 text-[12px]">
                  {data.facturation.topDebiteurs.map((d: any) => (
                    <li key={d.id} className="flex justify-between gap-2"><span className="truncate text-gray-700 dark:text-gray-300">{d.nom} <span className="text-gray-400">({d.nb})</span></span><span className="font-mono font-bold">{fmt(d.reste)} F</span></li>
                  ))}
                </ul>
              )}
            </Carte>
            <Carte titre="Trésorerie">
              <div className="space-y-3">
                <Kpi label="Total disponible" valeur={`${fmt(data.tresorerie.total)} F`} />
                <Kpi label="Caisses" valeur={`${fmt(data.tresorerie.caisses)} F`} />
                <Kpi label="Banques" valeur={`${fmt(data.tresorerie.banques)} F`} />
              </div>
            </Carte>
          </div>

          {/* TVA & FNE */}
          <Carte titre={`TVA et factures normalisées ${annee}`}>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              <Kpi label="Factures normalisées" valeur={String(data.fne.normalisees.nb)} sous={`${data.fne.tauxNormalisation} % des factures`} ton="vert" />
              <Kpi label="Non normalisées" valeur={String(data.fne.nonNormalisees.nb)} sous={`${fmt(data.fne.nonNormalisees.ttc)} F TTC`} ton={data.fne.nonNormalisees.nb ? 'rouge' : undefined} />
              <Kpi label="Base HT normalisée" valeur={`${fmt(data.fne.normalisees.ht)} F`} />
              <Kpi label="TVA collectée (FNE)" valeur={`${fmt(data.tva.collectee)} F`} />
              <Kpi label="TVA des avoirs" valeur={`${fmt(data.tva.avoirs.tva)} F`} sous={`${data.tva.avoirs.nb} avoir(s)`} />
            </div>

            <h3 className="mb-1.5 mt-4 text-[11px] font-bold text-gray-500">TVA par mois (cliquer un mois pour filtrer la liste)</h3>
            <div className="flex h-28 items-end gap-1">
              {data.tva.parMois.map((m: any) => {
                const tot = m.tvaFne + m.tvaAutres;
                return (
                  <button key={m.mois} onClick={() => { setMois(mois === m.mois ? undefined : m.mois); setPage(1); }} title={`${MOIS[m.mois - 1]} : TVA FNE ${fmt(m.tvaFne)} F · hors FNE ${fmt(m.tvaAutres)} F`} className={`flex h-full flex-1 flex-col justify-end ${mois === m.mois ? 'opacity-100' : mois ? 'opacity-50' : ''}`}>
                    <span className="block w-full rounded-t bg-amber-300 dark:bg-amber-400/50" style={{ height: `${(m.tvaAutres / maxTva) * 100}%` }} />
                    <span className="block w-full bg-primary-600" style={{ height: `${(m.tvaFne / maxTva) * 100}%`, minHeight: m.tvaFne ? 2 : 0 }} />
                    <span className="mt-1 text-[9px] text-gray-500">{MOIS[m.mois - 1]}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10px] text-gray-500"><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-primary-600" />TVA des factures normalisées <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-sm bg-amber-300" />factures sans N° normalisé</p>

            <h3 className="mb-1.5 mt-4 text-[11px] font-bold text-gray-500">Lignes de TVA des factures normalisées, par taux</h3>
            {data.tva.parTaux.length === 0 ? <p className="text-sm text-gray-500">Aucune ligne.</p> : (
              <div className="overflow-x-auto"><table className="w-full text-[12px]">
                <thead><tr className="text-left text-[10px] uppercase text-gray-500"><th className="py-1">Nature</th><th>Taux</th><th className="text-right">Factures</th><th className="text-right">Base HT</th><th className="text-right">TVA</th></tr></thead>
                <tbody>{data.tva.parTaux.map((t: any, i: number) => (
                  <tr key={i} className="border-t border-surface-100 dark:border-surface-700">
                    <td className="py-1">{t.ligneTva ? 'Ligne de TVA dédiée' : 'Prestation'}</td><td>{t.taux} %</td><td className="text-right font-mono">{t.nbFactures}</td><td className="text-right font-mono">{fmt(t.base)}</td><td className="text-right font-mono font-bold">{fmt(t.tva)}</td>
                  </tr>))}</tbody>
              </table></div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold text-gray-500">Factures normalisées{mois ? ` — ${MOIS[mois - 1]} ${annee}` : ` — ${annee}`} ({liste.total})</h3>
              <ChampRecherche value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="N° facture, N° FNE, client…" />
            </div>
            <div className="mt-2 overflow-x-auto"><table className="w-full text-[12px]">
              <thead><tr className="text-left text-[10px] uppercase text-gray-500"><th className="py-1">Facture</th><th>N° FNE</th><th>Client</th><th className="text-right">HT</th><th className="text-right">TVA</th><th className="text-right">TTC</th></tr></thead>
              <tbody>
                {liste.lignes.length === 0 && <tr><td colSpan={6} className="py-4 text-center text-gray-500">Aucune facture normalisée.</td></tr>}
                {liste.lignes.map((f: any) => (
                  <tr key={f.id} className="border-t border-surface-100 hover:bg-surface-50 dark:border-surface-700 dark:hover:bg-surface-700/40">
                    <td className="py-1.5"><Link href={`/facturation/${f.id}`} className="font-semibold text-primary-600 dark:text-primary-300">{f.numero}</Link></td>
                    <td className="font-mono text-[11px]">{f.numeroNormalise}</td>
                    <td className="max-w-[160px] truncate">{f.client}</td>
                    <td className="text-right font-mono">{fmt(f.ht)}</td>
                    <td className="text-right font-mono font-bold text-amber-700 dark:text-amber-300">{fmt(f.tva)}</td>
                    <td className="text-right font-mono">{fmt(f.ttc)}</td>
                  </tr>))}
              </tbody>
              {liste.totaux && liste.lignes.length > 0 && (
                <tfoot><tr className="border-t-2 border-surface-200 font-extrabold dark:border-surface-600"><td colSpan={3} className="py-1.5">Total ({liste.total})</td><td className="text-right font-mono">{fmt(liste.totaux.ht)}</td><td className="text-right font-mono">{fmt(liste.totaux.tva)}</td><td className="text-right font-mono">{fmt(liste.totaux.ttc)}</td></tr></tfoot>
              )}
            </table></div>
            {liste.pages > 1 && (
              <div className="mt-2 flex items-center justify-end gap-2 text-xs">
                <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="rounded border border-surface-200 px-2 py-1 disabled:opacity-40 dark:border-surface-600">Précédent</button>
                <span>{page} / {liste.pages}</span>
                <button disabled={page >= liste.pages} onClick={() => setPage(p => p + 1)} className="rounded border border-surface-200 px-2 py-1 disabled:opacity-40 dark:border-surface-600">Suivant</button>
              </div>
            )}
          </Carte>

          {/* Dossiers / dépenses / compta / douane */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Carte titre="Dossiers">
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(data.dossiers.parStatut).map(([k, v]: any) => <Kpi key={k} label={STATUTS_DOSSIER[k] || k} valeur={String(v)} />)}
              </div>
              <ul className="mt-3 space-y-1 text-[12px]">
                <li className="flex justify-between"><span>Ouverts depuis +90 j</span><b className="font-mono">{data.dossiers.anciens}</b></li>
                <li className="flex justify-between"><span>Dépenses sans facture</span><b className="font-mono">{data.dossiers.sansFacture}</b></li>
                <li className="flex justify-between"><span>En perte</span><b className={`font-mono ${data.dossiers.nbEnPerte ? 'text-red-600' : ''}`}>{data.dossiers.nbEnPerte}</b></li>
              </ul>
              {data.dossiers.enPerte.length > 0 && (
                <ul className="mt-2 space-y-0.5 border-t border-surface-100 pt-2 text-[11px] dark:border-surface-700">
                  {data.dossiers.enPerte.map((d: any) => <li key={d.id} className="flex justify-between"><Link href={`/dossiers/${d.id}`} className="text-primary-600 dark:text-primary-300">{d.numero}</Link><span className="font-mono text-red-600">−{fmt(d.ecart)} F</span></li>)}
                </ul>
              )}
            </Carte>
            <Carte titre={`Dépenses ${annee}`}>
              <Kpi label="Total validé" valeur={`${fmt(data.depenses.total)} F`} sous={`${data.depenses.nb} dépense(s)`} />
              <ul className="mt-3 space-y-1 text-[12px]">
                {data.depenses.categories.map((c: any) => <li key={c.categorie} className="flex justify-between gap-2"><span className="truncate">{c.categorie}</span><b className="font-mono">{fmt(c.total)}</b></li>)}
              </ul>
              <ul className="mt-3 space-y-1 border-t border-surface-100 pt-2 text-[12px] dark:border-surface-700">
                <li className="flex justify-between"><span>Non associées (dossiers facturés)</span><b className="font-mono">{data.depenses.nonAssociees.nb}</b></li>
                <li className="flex justify-between"><span>Sans dossier</span><b className="font-mono">{data.depenses.sansDossier.nb}</b></li>
              </ul>
            </Carte>
            <Carte titre="Comptabilité">
              <div className="space-y-3">
                <Kpi label="Factures à décider (FNE)" valeur={String(data.comptabilite.factures_a_decider)} ton={data.comptabilite.factures_a_decider ? 'ambre' : undefined} />
                <Kpi label="Pièces en attente" valeur={String(data.comptabilite.pieces_attente)} />
                <Kpi label="Pièces rejetées" valeur={String(data.comptabilite.pieces_rejetees)} ton={data.comptabilite.pieces_rejetees ? 'rouge' : undefined} />
              </div>
            </Carte>
            <Carte titre="Douane et cautions">
              <div className="space-y-3">
                <Kpi label="AT expirées" valeur={String(data.douane.atExpirees)} ton={data.douane.atExpirees ? 'rouge' : undefined} />
                <Kpi label="AT expirant sous 30 j" valeur={String(data.douane.atProches)} ton={data.douane.atProches ? 'ambre' : undefined} />
                <Kpi label="Cautions en cours" valeur={String(data.douane.cautionsEnCours)} sous={`${fmt(data.douane.cautionsMontant)} F`} />
              </div>
            </Carte>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
