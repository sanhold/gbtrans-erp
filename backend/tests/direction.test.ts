import { api, authHeader } from './helpers/http';
import { creerSocietesAB, ContexteSociete } from './helpers/monde';
import { creerClient } from './helpers/fixtures';

const annee = new Date().getFullYear();

describe('Module Directeur — synthèse de pilotage', () => {
  let A: ContexteSociete;
  let B: ContexteSociete;

  beforeAll(async () => {
    ({ A, B } = await creerSocietesAB());
    const clientId = (await creerClient(A, 'Client direction')).id;
    const creer = (numeroNormalise?: string) => api().post('/api/v1/factures').set(authHeader(A.token)).send({
      clientId, objet: 'Facture', numeroNormalise,
      lignes: [{ designation: 'Prestation', quantite: 1, prixUnitaire: 100000, tauxTVA: 18 }],
    });
    expect((await creer('FNE-DIR-1')).status).toBe(201);
    expect((await creer()).status).toBe(201);
  });

  it('retourne tous les secteurs et la TVA des factures normalisées', async () => {
    const r = await api().get(`/api/v1/direction/synthese?annee=${annee}`).set(authHeader(A.token));
    expect(r.status).toBe(200);
    const d = r.body.data;
    for (const k of ['facturation', 'fne', 'tva', 'dossiers', 'depenses', 'comptabilite', 'douane', 'tresorerie', 'anomalies']) expect(d).toHaveProperty(k);
    expect(d.tva.parMois).toHaveLength(12);
    expect(Array.isArray(d.anomalies)).toBe(true);
  });

  it('liste les factures normalisées (isolées par société)', async () => {
    const r = await api().get(`/api/v1/direction/factures-normalisees?annee=${annee}`).set(authHeader(A.token));
    expect(r.status).toBe(200);
    expect(r.body.data.lignes.every((l: any) => l.numeroNormalise)).toBe(true);
    const rb = await api().get(`/api/v1/direction/factures-normalisees?annee=${annee}`).set(authHeader(B.token));
    expect(rb.body.data.total).toBe(0);
  });

  it('refuse sans authentification', async () => {
    expect((await api().get('/api/v1/direction/synthese')).status).toBe(401);
  });
});
