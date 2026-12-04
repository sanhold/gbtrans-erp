/**
 * ETL : FINALISATION DE LA MISE À JOUR DU 24/11/2026 (à lancer APRÈS solder-creances.ts).
 *
 *  1. Factures non validées : celles que l'export marque EtatValider = 0 (hors supprimées) sont passées au statut
 *     BROUILLON. Les montants ne changent pas. Elles ne comptent plus parmi les factures validées dues.
 *  2. Créances de l'état sans fiche ni dossier en base : pour chaque entrée « creancesSansDossier » de
 *     parametres-reprise.json (dossier --maj, hors dépôt), création du client s'il manque et d'une facture de reprise
 *     du montant (sans dossier, montant repris tel quel, HT = TTC faute de détail).
 *
 * Simulation par défaut ; --appliquer pour écrire. Relançable : un second passage ne change plus rien.
 * Usage (depuis backend/) :
 *   npx tsx scripts/etl/finaliser-maj.ts [--appliquer] [--societe=ETL] [--maj="C:\Users\SANOGO\Desktop\dossier etl 2026"]
 */
import 'dotenv/config';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';
import { Row, str, num, lire, exigerHoteAttendu, lireParametres } from './commun';

const args = process.argv.slice(2);
const APPLIQUER = args.includes('--appliquer');
const opt = (nom: string, defaut: string) => args.find((a) => a.startsWith(`--${nom}=`))?.split('=').slice(1).join('=') ?? defaut;
const CODE_SOCIETE = opt('societe', 'ETL');
const MAJ = opt('maj', 'C:\\Users\\SANOGO\\Desktop\\dossier etl 2026');
const SORTIE = path.resolve(__dirname, '..', '..', 'logs', 'etl-maj-2026-11-24');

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

async function main() {
  garde();
  const societe = await prisma.societe.findUnique({ where: { code: CODE_SOCIETE } });
  if (!societe) { console.error(`Société « ${CODE_SOCIETE} » introuvable.`); process.exit(1); }
  const societeId = societe.id;
  const { creancesSansDossier } = lireParametres(MAJ); // avant toute écriture

  // ---------- 1. Factures non validées -> BROUILLON ----------
  const nonValidees = new Set<string>();
  for (const f of ['FactureClient', 'Facture base 2025']) {
    if (!fs.existsSync(path.join(MAJ, `${f}.xlsx`))) { console.error(`Fichier absent : ${f}.xlsx`); process.exit(1); }
    (lire(MAJ, f) as Row[]).forEach((r) => { if (str(r.NumFact) && num(r.EtatValider) !== 1 && num(r.EtatSupprimer) !== 1) nonValidees.add(str(r.NumFact)!.toUpperCase()); });
  }
  const candidates = await prisma.facture.findMany({
    where: { societeId, type: 'FACTURE', statut: { in: ['VALIDEE', 'PARTIELLEMENT_PAYEE', 'PAYEE'] } },
    select: { id: true, numero: true, statut: true, resteAPayer: true },
  });
  const aPasser = candidates.filter((f) => nonValidees.has(f.numero.toUpperCase()));
  console.log(`Factures non validées dans l'export : ${nonValidees.size} ; à passer en brouillon : ${aPasser.length} (reste ${fmt(aPasser.reduce((s, f) => s + Number(f.resteAPayer), 0))})`);
  if (APPLIQUER && aPasser.length) await prisma.facture.updateMany({ where: { id: { in: aPasser.map((f) => f.id) } }, data: { statut: 'BROUILLON' } });

  // ---------- 2. Créances sans fiche ni dossier ----------
  const importUser = await prisma.utilisateur.findUnique({ where: { email: 'etl-import@etl-import.local' }, select: { id: true } });
  if (!importUser) { console.error('Utilisateur de reprise introuvable.'); process.exit(1); }
  let clientsCrees = 0;
  for (const cr of creancesSansDossier) {
    let client = await prisma.client.findFirst({ where: { societeId, raisonSociale: cr.client }, select: { id: true } });
    if (!client) {
      const codes = (await prisma.client.findMany({ where: { societeId, code: { startsWith: 'CL2026' } }, select: { code: true } })).map((c) => Number(c.code.slice(6))).filter((n) => Number.isFinite(n));
      const code = `CL2026${Math.max(0, ...codes) + 1}`;
      const id = randomUUID(); client = { id };
      console.log(`Client ${cr.client} à créer (code ${code})`);
      if (APPLIQUER) { await prisma.client.create({ data: { id, societeId, code, type: 'ENTREPRISE', raisonSociale: cr.client } }); clientsCrees++; }
    } else console.log(`Client ${cr.client} déjà présent`);
    const facExiste = await prisma.facture.findFirst({ where: { societeId, numero: cr.numero }, select: { id: true } });
    if (facExiste) { console.log(`Facture ${cr.numero} déjà présente`); continue; }
    console.log(`Facture de reprise ${cr.numero} à créer : ${fmt(cr.montant)} F`);
    if (APPLIQUER) {
      await prisma.facture.create({ data: {
        societeId, numero: cr.numero, type: 'FACTURE', clientId: client.id, createurId: importUser.id, dateFacture: new Date(cr.date), dateEcheance: new Date(cr.echeance),
        objet: cr.objet, statut: 'VALIDEE',
        montantHT: cr.montant, montantTVA: 0, montantTTC: cr.montant, montantPaye: 0, resteAPayer: cr.montant,
        observations: cr.observations } });
    }
  }

  fs.mkdirSync(SORTIE, { recursive: true });
  fs.writeFileSync(path.join(SORTIE, 'finalisation-brouillons.csv'), '\ufeff' + ['facture;statut avant;reste', ...aPasser.map((f) => `${f.numero};${f.statut};${Number(f.resteAPayer)}`)].join('\r\n'));
  console.log(`\nClients créés : ${clientsCrees}\nRapports : ${SORTIE}\n${APPLIQUER ? 'DONNÉES ÉCRITES EN BASE.' : 'Simulation : aucune donnée écrite. Relancer avec --appliquer.'}`);
}

main().catch((e) => { console.error('ÉCHEC :', e); process.exit(1); }).finally(() => prisma.$disconnect());
