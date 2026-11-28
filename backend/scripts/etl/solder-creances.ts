/**
 * ETL : MISE EN SOLDE DES FACTURES D'APRÈS L'« ETAT DE CREANCE 2026 » (décision du propriétaire, 24/11/2026).
 *
 * Règle : l'état de créance (feuille « ETAT DE CREANCE 2026 » du classeur c.xlsx) fait foi pour les créances clients.
 * Toute facture validée qui n'est pas couverte par l'état est soldée. Le solde d'un client de l'état reste dû sur ses
 * factures :
 *   1. d'abord celles des dossiers cités sur la ligne de l'état (ex. I-354/2023), dans la limite du solde de la ligne ;
 *   2. puis, pour le reste du solde, sur ses factures les plus récentes (les plus anciennes sont soldées d'abord).
 * Les factures NON VALIDÉES (EtatValider = 0 dans l'export) ne sont ni soldées ni comptées : elles restent telles quelles.
 * Les avoirs et les factures annulées ne sont pas touchés.
 *
 * Aucun paiement n'est créé (aucun mouvement de caisse ou de banque) : la facture est marquée payée par reprise,
 * mention dans `observations`. Relançable : un second passage ne change plus rien.
 *
 * Usage (depuis backend/), APRÈS les mises à jour 5.2/5.3 :
 *   npx tsx scripts/etl/solder-creances.ts [--appliquer] [--societe=ETL]
 *        [--classeur="C:\Users\SANOGO\Desktop\dossier etl 2026\c.xlsx"] [--maj="C:\Users\SANOGO\Desktop\dossier etl 2026"]
 * Les correspondances de noms viennent de parametres-reprise.json (dossier --maj, hors dépôt).
 * Sans --appliquer : simulation. Base non locale refusée sans ETL_AUTORISER_DISTANT=OUI_PRODUCTION et ETL_HOTE_ATTENDU.
 */
import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';
import { PrismaClient } from '@prisma/client';
import { Row, str, num, norm, lire, exigerHoteAttendu, lireParametres } from './commun';

const args = process.argv.slice(2);
const APPLIQUER = args.includes('--appliquer');
const opt = (nom: string, defaut: string) => args.find((a) => a.startsWith(`--${nom}=`))?.split('=').slice(1).join('=') ?? defaut;
const CODE_SOCIETE = opt('societe', 'ETL');
const MAJ = opt('maj', 'C:\\Users\\SANOGO\\Desktop\\dossier etl 2026');
const CLASSEUR = opt('classeur', path.join(MAJ, 'c.xlsx'));
const FEUILLE = 'ETAT DE CREANCE 2026';
const SORTIE = path.resolve(__dirname, '..', '..', 'logs', 'etl-maj-2026-11-24');
const MARQUE = 'Soldée par reprise (état de créance 2026, 24/11/2026)';

/** Noms de l'état -> noms en base (après normalisation) quand ils diffèrent. Plusieurs clients en base possibles. */
const ALIAS = lireParametres(MAJ).alias;

const garde = () => {
  const m = (process.env.DATABASE_URL || '').match(/@([^:/]+)(?::\d+)?\/([^?]+)/);
  const hote = m?.[1] ?? '?';
  console.log(`Base cible : ${hote} / ${m?.[2] ?? '?'}  (${APPLIQUER ? 'ÉCRITURE' : 'simulation, aucune écriture'})`);
  exigerHoteAttendu(hote);
  if (!['localhost', '127.0.0.1', '::1'].includes(hote) && process.env.ETL_AUTORISER_DISTANT !== 'OUI_PRODUCTION') {
    console.error(`REFUS : la base ${hote} n'est pas locale. Définir ETL_AUTORISER_DISTANT=OUI_PRODUCTION.`); process.exit(1);
  }
};
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR').replace(/\u202f/g, ' ');
const prisma = new PrismaClient();

type Ligne = { client: string; refs: string[]; solde: number };

/** Lecture de la feuille : le client est repris de la ligne précédente quand la cellule est vide. */
function lireEtat(): Ligne[] {
  const wb = XLSX.readFile(CLASSEUR);
  const a = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[FEUILLE], { header: 1, defval: null, raw: true });
  const res: Ligne[] = []; let cur: string | null = null;
  for (const r of a.slice(3)) {
    if (String(r[0] ?? '').toUpperCase() === 'TOTAL') break;
    if (r[1]) cur = String(r[1]).replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    if (!cur) continue;
    const refs = `${r[2] ?? ''} ${r[3] ?? ''}`.toUpperCase().match(/[IEO]-\d{1,4}\s*\/\s*\d{2,4}/g) ?? [];
    res.push({ client: cur, refs: refs.map((x) => x.replace(/\s/g, '')), solde: num(r[6]) });
  }
  return res;
}
const refNorm = (x: string) => { const m = x.match(/^([IEO])-0*(\d+)\/(\d{2,4})$/); if (!m) return x; return `${m[1]}-${Number(m[2])}/${m[3].length === 2 ? '20' + m[3] : m[3]}`; };

async function main() {
  garde();
  const societe = await prisma.societe.findUnique({ where: { code: CODE_SOCIETE } });
  if (!societe) { console.error(`Société « ${CODE_SOCIETE} » introuvable.`); process.exit(1); }
  const societeId = societe.id;

  // Factures non validées dans l'export (jamais soldées ni comptées)
  const nonValidees = new Set<string>();
  for (const f of ['FactureClient', 'Facture base 2025']) {
    const p = path.join(MAJ, `${f}.xlsx`); if (!fs.existsSync(p)) continue;
    (lire(MAJ, f) as Row[]).forEach((r) => { if (str(r.NumFact) && num(r.EtatValider) !== 1 && num(r.EtatSupprimer) !== 1) nonValidees.add(str(r.NumFact)!.toUpperCase()); });
  }

  const clients = await prisma.client.findMany({ where: { societeId }, select: { id: true, raisonSociale: true } });
  const parNom = new Map<string, string[]>(); clients.forEach((c) => parNom.set(norm(c.raisonSociale), [...(parNom.get(norm(c.raisonSociale)) ?? []), c.id]));
  const trouverClients = (nom: string): string[] => {
    const k = norm(nom);
    if (ALIAS[nom]) return ALIAS[nom].flatMap((n) => parNom.get(norm(n)) ?? []);
    if (parNom.has(k)) return parNom.get(k)!;
    const pref = [...parNom.keys()].filter((x) => x.startsWith(k + ' '));
    return pref.length === 1 ? parNom.get(pref[0])! : [];
  };

  const etat = lireEtat();
  const parClient = new Map<string, Ligne[]>(); etat.forEach((l) => parClient.set(l.client, [...(parClient.get(l.client) ?? []), l]));
  console.log(`État de créance : ${etat.length} lignes, ${parClient.size} clients, solde ${fmt(etat.reduce((s, l) => s + l.solde, 0))}`);

  const factures = await prisma.facture.findMany({
    where: { societeId, type: 'FACTURE', statut: { in: ['VALIDEE', 'PARTIELLEMENT_PAYEE', 'PAYEE'] } },
    select: { id: true, numero: true, clientId: true, dateFacture: true, montantTTC: true, montantPaye: true, resteAPayer: true, statut: true, observations: true, dossier: { select: { numero: true } } },
  });
  const cibleReste = new Map<string, number>(); // facture -> reste dû voulu
  const ignoreesNonValidees: string[] = [];
  for (const f of factures) {
    if (nonValidees.has(f.numero.toUpperCase())) { ignoreesNonValidees.push(f.numero); continue; }
    cibleReste.set(f.id, 0);
  }

  const rapportClient: (string | number)[][] = [['client état', 'clients en base', 'solde état', 'reste dû en base avant', 'reste dû après', 'remarque']];
  const idsDesClientsDeLEtat = new Set<string>();
  for (const [nom, lignes] of parClient) {
    const ids = trouverClients(nom); ids.forEach((i) => idsDesClientsDeLEtat.add(i));
    const solde = Math.max(0, lignes.reduce((s, l) => s + l.solde, 0));
    const ses = factures.filter((f) => ids.includes(f.clientId) && cibleReste.has(f.id)).sort((a, b) => b.dateFacture.getTime() - a.dateFacture.getTime());
    const avant = ses.reduce((s, f) => s + Number(f.resteAPayer), 0);
    if (!ids.length) { rapportClient.push([nom, '', solde, '', '', 'CLIENT INTROUVABLE EN BASE : aucune facture touchée, à traiter à la main']); continue; }
    let restant = solde; const reste = new Map<string, number>(ses.map((f) => [f.id, 0]));
    const prends = (f: (typeof ses)[number], plafond: number) => { const dispo = Math.max(0, Number(f.montantTTC) - reste.get(f.id)!); const v = Math.min(dispo, plafond); reste.set(f.id, reste.get(f.id)! + v); return v; };
    for (const l of lignes) { // 1. dossiers cités
      if (l.solde <= 0 || !l.refs.length) continue; let cap = l.solde; const refs = new Set(l.refs.map(refNorm));
      for (const f of ses) { if (cap <= 0) break; if (f.dossier && refs.has(refNorm(f.dossier.numero))) { const v = prends(f, Math.min(cap, restant)); cap -= v; restant -= v; } }
    }
    for (const f of ses) { if (restant <= 0) break; restant -= prends(f, restant); } // 2. plus récentes
    ses.forEach((f) => cibleReste.set(f.id, Math.round(reste.get(f.id)! * 100) / 100));
    const apres = [...reste.values()].reduce((s, v) => s + v, 0);
    rapportClient.push([nom, ids.length, solde, Math.round(avant), Math.round(apres), restant > 1 ? `solde de l'état supérieur aux factures en base de ${fmt(restant)} (créance non rattachée)` : lignes.some((l) => l.solde < 0) ? 'solde négatif dans l\'état (avoir client)' : '']);
  }

  // Modifications
  const maj: { id: string; numero: string; client: string; avant: number; apres: number; ttc: number }[] = [];
  const nomClient = new Map(clients.map((c) => [c.id, c.raisonSociale]));
  for (const f of factures) {
    if (!cibleReste.has(f.id)) continue;
    const ttc = Number(f.montantTTC); const voulu = cibleReste.get(f.id)!; const actuel = Number(f.resteAPayer);
    if (Math.abs(voulu - actuel) <= 1) continue;
    maj.push({ id: f.id, numero: f.numero, client: nomClient.get(f.clientId) ?? '', avant: actuel, apres: voulu, ttc });
  }
  const hors = maj.filter((m) => !idsDesClientsDeLEtat.has(factures.find((f) => f.id === m.id)!.clientId));
  const soldees = maj.filter((m) => m.apres <= 1).length;
  const avantTotal = factures.filter((f) => cibleReste.has(f.id)).reduce((s, f) => s + Number(f.resteAPayer), 0);
  const apresTotal = [...cibleReste.values()].reduce((s, v) => s + v, 0);
  const nonValidesReste = factures.filter((f) => !cibleReste.has(f.id)).reduce((s, f) => s + Number(f.resteAPayer), 0);
  console.log(`Factures validées : ${cibleReste.size} ; à modifier : ${maj.length} (dont ${soldees} soldées, ${hors.length} de clients absents de l'état)`);
  console.log(`Reste dû avant : ${fmt(avantTotal)} -> après : ${fmt(apresTotal)} (état : ${fmt(etat.reduce((s, l) => s + Math.max(0, l.solde), 0))})`);
  console.log(`Factures non validées laissées intactes : ${ignoreesNonValidees.length} (reste ${fmt(nonValidesReste)})`);

  if (APPLIQUER) {
    for (const m of maj) {
      const f = factures.find((x) => x.id === m.id)!;
      const paye = m.ttc - m.apres;
      await prisma.facture.update({ where: { id: m.id }, data: { montantPaye: paye, resteAPayer: m.apres, statut: m.apres <= 1 ? 'PAYEE' : paye > 0 ? 'PARTIELLEMENT_PAYEE' : 'VALIDEE', observations: `${f.observations ? f.observations + '\n' : ''}${MARQUE}` } });
    }
  }
  fs.mkdirSync(SORTIE, { recursive: true });
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const ecrire = (nom: string, lignes: (string | number)[][]) => fs.writeFileSync(path.join(SORTIE, nom), '\ufeff' + lignes.map((l) => l.map(esc).join(';')).join('\r\n'));
  ecrire('solde-creances-clients.csv', rapportClient);
  ecrire('solde-creances-factures.csv', [['facture', 'client', 'TTC', 'reste avant', 'reste après'], ...maj.map((m) => [m.numero, m.client, m.ttc, m.avant, m.apres])]);
  ecrire('solde-creances-non-validees.csv', [['facture non validée (laissée intacte)'], ...ignoreesNonValidees.map((n) => [n])]);
  console.log(`\nRapports : ${SORTIE}\n${APPLIQUER ? 'DONNÉES ÉCRITES EN BASE.' : 'Simulation : aucune donnée écrite. Relancer avec --appliquer.'}`);
}

main().catch((e) => { console.error('ÉCHEC :', e); process.exit(1); }).finally(() => prisma.$disconnect());
