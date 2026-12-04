import prisma from '../src/config/database';
import { api, authHeader } from './helpers/http';
import { creerSocietesAB, ContexteSociete } from './helpers/monde';
import { creerClient, creerDossier } from './helpers/fixtures';

const FACTURES = '/api/v1/factures';

describe('Dépenses du dossier associées à une facture (refacturation)', () => {
  let A: ContexteSociete;
  let B: ContexteSociete;
  let clientId: string;
  let dossierId: string;
  const dep: string[] = [];

  const nouvelleDepense = async (montant: number, societeId = A.societeId, dossier: string | null = dossierId) =>
    (await prisma.depense.create({
      data: { societeId, dossierId: dossier, numero: `DEP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, categorie: 'PASSAGE', designation: 'Passage', montant, modePaiement: 'ESPECES', statut: 'VALIDE' },
    })).id;

  const creer = (depenseIds: string[], ctx = A) => api().post(FACTURES).set(authHeader(ctx.token)).send({
    clientId, dossierId, objet: 'Facture dossier', depenseIds,
    lignes: [{ designation: 'Prestation', quantite: 1, prixUnitaire: 100000, tauxTVA: 18 }],
  });
  const disponibles = async () => (await api().get(`${FACTURES}/depenses-disponibles?dossierId=${dossierId}`).set(authHeader(A.token))).body.data as { id: string }[];

  beforeAll(async () => {
    ({ A, B } = await creerSocietesAB());
    clientId = (await creerClient(A, 'Client refacturation')).id;
    dossierId = (await creerDossier(A, clientId, `REF-${Date.now()}`)).id;
    for (const m of [10000, 20000, 30000]) dep.push(await nouvelleDepense(m));
  });

  it('propose les dépenses du dossier non encore associées', async () => {
    const ids = (await disponibles()).map(d => d.id);
    expect(ids).toEqual(expect.arrayContaining(dep));
  });

  it('associe les dépenses choisies à la facture, sans les ajouter à ses lignes ni à son montant', async () => {
    const r = await creer([dep[0], dep[1]]);
    expect(r.status).toBe(201);
    expect(r.body.data.lignes).toHaveLength(1);
    const f = await api().get(`${FACTURES}/${r.body.data.id}`).set(authHeader(A.token));
    expect(f.body.data.depensesAssociees.map((d: any) => d.id).sort()).toEqual([dep[0], dep[1]].sort());
    expect(Number(f.body.data.montantHT)).toBe(100000);
  });

  it('à la refacturation, seules les dépenses non associées sont proposées', async () => {
    expect((await disponibles()).map(d => d.id)).toEqual([dep[2]]);
  });

  it('refuse une dépense déjà associée à une autre facture', async () => {
    const r = await creer([dep[0]]);
    expect(r.status).toBe(400);
  });

  it('refuse la dépense d\'un autre dossier ou d\'une autre société', async () => {
    const autre = await nouvelleDepense(5000, A.societeId, null);
    expect((await creer([autre])).status).toBe(400);
    const etrangere = await nouvelleDepense(5000, B.societeId, null);
    expect((await creer([etrangere])).status).toBe(400);
  });

  it('annuler la facture libère ses dépenses', async () => {
    const r = await creer([dep[2]]);
    expect(r.status).toBe(201);
    expect(await disponibles()).toHaveLength(0);
    const ann = await api().patch(`${FACTURES}/${r.body.data.id}/annuler`).set(authHeader(A.token));
    expect(ann.status).toBe(200);
    expect((await disponibles()).map(d => d.id)).toEqual([dep[2]]);
  });

  it('modifie les dépenses associées d\'une facture existante', async () => {
    const r = await creer([]);
    const put = await api().put(`${FACTURES}/${r.body.data.id}/depenses`).set(authHeader(A.token)).send({ depenseIds: [dep[2]] });
    expect(put.status).toBe(200);
    expect(put.body.data.map((d: any) => d.id)).toEqual([dep[2]]);
    const vide = await api().put(`${FACTURES}/${r.body.data.id}/depenses`).set(authHeader(A.token)).send({ depenseIds: [] });
    expect(vide.body.data).toHaveLength(0);
    expect((await disponibles()).map(d => d.id)).toContain(dep[2]);
  });

  it('créer un avoir libère automatiquement les dépenses de la facture', async () => {
    const d = await nouvelleDepense(7000);
    const f = await creer([d]);
    expect(f.status).toBe(201);
    expect((await disponibles()).map(x => x.id)).not.toContain(d);
    await api().patch(`${FACTURES}/${f.body.data.id}/valider`).set(authHeader(A.token));
    const av = await api().post(`${FACTURES}/${f.body.data.id}/avoir`).set(authHeader(A.token)).send({ motif: 'Erreur de facturation' });
    expect(av.status).toBe(201);
    expect((await disponibles()).map(x => x.id)).toContain(d);
    const fiche = await api().get(`${FACTURES}/${f.body.data.id}`).set(authHeader(A.token));
    expect(fiche.body.data.depensesAssociees).toHaveLength(0);
  });
});
