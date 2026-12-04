import { Prisma } from '@prisma/client';
import prisma from '../../config/database';

const num = (v: unknown) => Number(v ?? 0);
const FACTURE_VALIDE = Prisma.sql`f.type = 'FACTURE' AND f.statut NOT IN ('BROUILLON','ANNULEE')`;
const FNE_SAISI = Prisma.sql`coalesce(trim(f."numeroNormalise"), '') <> ''`;

export type Gravite = 'critique' | 'attention' | 'info';
export interface Anomalie { cle: string; secteur: string; libelle: string; detail: string; gravite: Gravite; nombre: number; montant?: number; lien: string }

/** Synthèse de pilotage du Directeur : tous les secteurs sur une page, avec les points à corriger. */
export class DirectionService {
  async synthese(societeId: string, annee: number) {
    const debut = new Date(Date.UTC(annee, 0, 1));
    const fin = new Date(Date.UTC(annee + 1, 0, 1));
    const S = societeId;

    const [
      factAnnee, parMois, parTaux, avoirsAnnee, balance, topDebiteurs,
      dossiersStatut, dossiersAnciens, dossiersSansFacture, dossiersPerte,
      depAnnee, depCategories, depNonAssociees, depSansDossier,
      compta, atCautions, tresorerie,
      sansFne, doublonsFne, tvaIncoherente, retard90, brouillons, sansDossier,
    ] = await Promise.all([
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb,
          coalesce(sum(f."montantHT"),0)::float8 AS ht, coalesce(sum(f."montantTVA"),0)::float8 AS tva, coalesce(sum(f."montantTTC"),0)::float8 AS ttc,
          coalesce(sum(f."montantPaye"),0)::float8 AS paye, coalesce(sum(f."resteAPayer"),0)::float8 AS reste,
          count(*) FILTER (WHERE ${FNE_SAISI})::int AS nb_fne,
          coalesce(sum(f."montantHT") FILTER (WHERE ${FNE_SAISI}),0)::float8 AS ht_fne,
          coalesce(sum(f."montantTVA") FILTER (WHERE ${FNE_SAISI}),0)::float8 AS tva_fne,
          coalesce(sum(f."montantTTC") FILTER (WHERE ${FNE_SAISI}),0)::float8 AS ttc_fne
        FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}`,
      prisma.$queryRaw<any[]>`SELECT extract(month FROM f."dateFacture")::int AS mois,
          count(*) FILTER (WHERE ${FNE_SAISI})::int AS nb_fne, count(*) FILTER (WHERE NOT (${FNE_SAISI}))::int AS nb_autres,
          coalesce(sum(f."montantTVA") FILTER (WHERE ${FNE_SAISI}),0)::float8 AS tva_fne,
          coalesce(sum(f."montantTVA") FILTER (WHERE NOT (${FNE_SAISI})),0)::float8 AS tva_autres,
          coalesce(sum(f."montantHT") FILTER (WHERE ${FNE_SAISI}),0)::float8 AS ht_fne
        FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}
        GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<any[]>`SELECT l."tauxTVA"::float8 AS taux, l."estTVA" AS ligne_tva, count(DISTINCT f.id)::int AS nb_factures,
          coalesce(sum(l."montantHT"),0)::float8 AS base, coalesce(sum(l."montantTVA"),0)::float8 AS tva
        FROM lignes_factures l JOIN factures f ON f.id = l."factureId"
        WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND ${FNE_SAISI} AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}
        GROUP BY 1, 2 ORDER BY 2, 1 DESC`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(f."montantTVA"),0)::float8 AS tva, coalesce(sum(f."montantTTC"),0)::float8 AS ttc
        FROM factures f WHERE f."societeId" = ${S} AND f.type = 'AVOIR' AND f.statut <> 'ANNULEE' AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}`,
      prisma.$queryRaw<any[]>`SELECT
          coalesce(sum(f."resteAPayer") FILTER (WHERE f."dateEcheance" >= now()),0)::float8 AS non_echu,
          coalesce(sum(f."resteAPayer") FILTER (WHERE f."dateEcheance" < now() AND f."dateEcheance" >= now() - interval '30 days'),0)::float8 AS j0_30,
          coalesce(sum(f."resteAPayer") FILTER (WHERE f."dateEcheance" < now() - interval '30 days' AND f."dateEcheance" >= now() - interval '60 days'),0)::float8 AS j31_60,
          coalesce(sum(f."resteAPayer") FILTER (WHERE f."dateEcheance" < now() - interval '60 days' AND f."dateEcheance" >= now() - interval '90 days'),0)::float8 AS j61_90,
          coalesce(sum(f."resteAPayer") FILTER (WHERE f."dateEcheance" < now() - interval '90 days'),0)::float8 AS plus_90,
          coalesce(sum(f."resteAPayer"),0)::float8 AS total
        FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND f."resteAPayer" > 0`,
      prisma.$queryRaw<any[]>`SELECT c.id, c."raisonSociale" AS nom, count(*)::int AS nb, coalesce(sum(f."resteAPayer"),0)::float8 AS reste
        FROM factures f JOIN clients c ON c.id = f."clientId"
        WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND f."resteAPayer" > 0 GROUP BY c.id, c."raisonSociale" ORDER BY reste DESC LIMIT 5`,
      prisma.$queryRaw<any[]>`SELECT statut::text AS statut, count(*)::int AS nb FROM dossiers WHERE "societeId" = ${S} GROUP BY 1`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb FROM dossiers WHERE "societeId" = ${S} AND statut IN ('NOUVEAU','EN_COURS') AND "dateCreation" < now() - interval '90 days'`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb FROM dossiers d WHERE d."societeId" = ${S} AND d.statut IN ('EN_COURS','TERMINE')
        AND NOT EXISTS (SELECT 1 FROM factures f WHERE f."dossierId" = d.id AND f.type = 'FACTURE' AND f.statut NOT IN ('BROUILLON','ANNULEE'))
        AND EXISTS (SELECT 1 FROM depenses x WHERE x."dossierId" = d.id AND x.statut = 'VALIDE')`,
      prisma.$queryRaw<any[]>`SELECT d.id, coalesce(d."numeroPhysique", d.numero) AS numero, fa.ht::float8 AS facture_ht, de.dep::float8 AS depenses
        FROM dossiers d
        JOIN (SELECT "dossierId", sum("montantHT") AS ht FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND f."dossierId" IS NOT NULL GROUP BY 1) fa ON fa."dossierId" = d.id
        JOIN (SELECT "dossierId", sum(montant) AS dep FROM depenses WHERE "societeId" = ${S} AND statut = 'VALIDE' AND "dossierId" IS NOT NULL GROUP BY 1) de ON de."dossierId" = d.id
        WHERE d."societeId" = ${S} AND de.dep > fa.ht ORDER BY (de.dep - fa.ht) DESC LIMIT 200`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(montant),0)::float8 AS total FROM depenses WHERE "societeId" = ${S} AND statut = 'VALIDE' AND "dateDepense" >= ${debut} AND "dateDepense" < ${fin}`,
      prisma.$queryRaw<any[]>`SELECT categorie, count(*)::int AS nb, coalesce(sum(montant),0)::float8 AS total FROM depenses WHERE "societeId" = ${S} AND statut = 'VALIDE' AND "dateDepense" >= ${debut} AND "dateDepense" < ${fin} GROUP BY 1 ORDER BY total DESC LIMIT 6`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(x.montant),0)::float8 AS total FROM depenses x
        WHERE x."societeId" = ${S} AND x.statut = 'VALIDE' AND x."factureId" IS NULL AND x."dossierId" IS NOT NULL
          AND EXISTS (SELECT 1 FROM factures f WHERE f."dossierId" = x."dossierId" AND f.type = 'FACTURE' AND f.statut NOT IN ('BROUILLON','ANNULEE'))`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(montant),0)::float8 AS total FROM depenses WHERE "societeId" = ${S} AND statut = 'VALIDE' AND "dossierId" IS NULL AND "dateDepense" >= ${debut} AND "dateDepense" < ${fin}`,
      prisma.$queryRaw<any[]>`SELECT
          (SELECT count(*)::int FROM ecritures_en_attente WHERE "societeId" = ${S} AND statut = 'EN_ATTENTE') AS pieces_attente,
          (SELECT count(*)::int FROM ecritures_en_attente WHERE "societeId" = ${S} AND statut = 'REJETEE') AS pieces_rejetees,
          (SELECT count(*)::int FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND NOT EXISTS (SELECT 1 FROM decisions_fne d WHERE d."factureId" = f.id)) AS factures_a_decider`,
      prisma.$queryRaw<any[]>`SELECT
          (SELECT count(*)::int FROM admissions_temporaires WHERE "societeId" = ${S} AND statut = 'EXPIREE') AS at_expirees,
          (SELECT count(*)::int FROM admissions_temporaires WHERE "societeId" = ${S} AND statut = 'ACTIVE' AND "dateExpiration" < now() + interval '30 days' AND "dateExpiration" >= now()) AS at_proches,
          (SELECT count(*)::int FROM cautions WHERE "societeId" = ${S} AND statut IN ('EN_ATTENTE','COURRIER_DEPOSE')) AS cautions_en_cours,
          (SELECT coalesce(sum(montant),0)::float8 FROM cautions WHERE "societeId" = ${S} AND statut IN ('EN_ATTENTE','COURRIER_DEPOSE')) AS cautions_montant`,
      prisma.$queryRaw<any[]>`SELECT
          (SELECT coalesce(sum(solde),0)::float8 FROM caisses WHERE "societeId" = ${S} AND actif) AS caisses,
          (SELECT coalesce(sum(solde),0)::float8 FROM comptes_bancaires WHERE "societeId" = ${S} AND actif) AS banques`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(f."montantTTC"),0)::float8 AS ttc FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND NOT (${FNE_SAISI}) AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb FROM (SELECT trim(f."numeroNormalise") FROM factures f WHERE f."societeId" = ${S} AND f.statut <> 'ANNULEE' AND ${FNE_SAISI} GROUP BY 1 HAVING count(*) > 1) q`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(f."montantTTC"),0)::float8 AS ttc FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND ${FNE_SAISI} AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}
        AND abs(f."montantTVA" - coalesce((SELECT sum(l."montantTVA") FROM lignes_factures l WHERE l."factureId" = f.id), 0)) > 1`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(f."resteAPayer"),0)::float8 AS reste FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND f."resteAPayer" > 0 AND f."dateEcheance" < now() - interval '90 days'`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(f."montantTTC"),0)::float8 AS ttc FROM factures f WHERE f."societeId" = ${S} AND f.type = 'FACTURE' AND f.statut = 'BROUILLON' AND f."dateFacture" < now() - interval '30 days'`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(f."montantTTC"),0)::float8 AS ttc FROM factures f WHERE f."societeId" = ${S} AND ${FACTURE_VALIDE} AND f."dossierId" IS NULL AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}`,
    ]);

    const fa = factAnnee[0] || {};
    const statuts: Record<string, number> = {};
    for (const r of dossiersStatut) statuts[r.statut] = r.nb;
    const mois = Array.from({ length: 12 }, (_, i) => {
      const r = parMois.find((m: any) => m.mois === i + 1);
      return { mois: i + 1, nbFne: r?.nb_fne ?? 0, nbAutres: r?.nb_autres ?? 0, tvaFne: r?.tva_fne ?? 0, tvaAutres: r?.tva_autres ?? 0, htFne: r?.ht_fne ?? 0 };
    });

    const anomalies: Anomalie[] = [];
    const ajouter = (a: Omit<Anomalie, 'nombre'> & { nombre: number }) => { if (a.nombre > 0) anomalies.push(a); };
    ajouter({ cle: 'sans-fne', secteur: 'Facture normalisée', libelle: 'Factures validées sans N° de facture normalisée', detail: `Sur ${annee} : à normaliser pour entrer en comptabilité`, gravite: 'critique', nombre: sansFne[0].nb, montant: sansFne[0].ttc, lien: '/facturation' });
    ajouter({ cle: 'fne-doublons', secteur: 'Facture normalisée', libelle: 'N° de facture normalisée en doublon', detail: 'Un même numéro figure sur plusieurs factures', gravite: 'critique', nombre: doublonsFne[0].nb, lien: '/facturation' });
    ajouter({ cle: 'tva-incoherente', secteur: 'TVA', libelle: 'Factures normalisées dont la TVA ne correspond pas à leurs lignes', detail: 'Écart de plus de 1 F entre la TVA de la facture et la somme des lignes', gravite: 'critique', nombre: tvaIncoherente[0].nb, montant: tvaIncoherente[0].ttc, lien: '/facturation' });
    ajouter({ cle: 'retard-90', secteur: 'Recouvrement', libelle: 'Factures impayées depuis plus de 90 jours d\'échéance', detail: 'Créances à relancer en priorité', gravite: 'critique', nombre: retard90[0].nb, montant: retard90[0].reste, lien: '/finance/creances-clients' });
    ajouter({ cle: 'dossiers-perte', secteur: 'Dossiers', libelle: 'Dossiers dont les dépenses dépassent le montant facturé', detail: 'Marge négative à vérifier (facturation incomplète ou dépenses à contrôler)', gravite: 'critique', nombre: dossiersPerte.length, montant: dossiersPerte.reduce((s: number, d: any) => s + (d.depenses - d.facture_ht), 0), lien: '/finance/etat-facturation-dossier' });
    ajouter({ cle: 'dossiers-sans-facture', secteur: 'Dossiers', libelle: 'Dossiers avec dépenses mais sans facture', detail: 'Dossiers en cours ou terminés à facturer', gravite: 'attention', nombre: dossiersSansFacture[0].nb, lien: '/finance/etat-facturation-dossier' });
    ajouter({ cle: 'dep-non-associees', secteur: 'Dépenses', libelle: 'Dépenses de dossiers facturés non associées à une facture', detail: 'À associer depuis la fiche facture (refacturation)', gravite: 'attention', nombre: depNonAssociees[0].nb, montant: depNonAssociees[0].total, lien: '/facturation' });
    ajouter({ cle: 'pieces-rejetees', secteur: 'Comptabilité', libelle: 'Pièces rejetées de la comptabilité', detail: 'À corriger ou restaurer', gravite: 'attention', nombre: compta[0].pieces_rejetees, lien: '/compta-reel/rejetees' });
    ajouter({ cle: 'pieces-attente', secteur: 'Comptabilité', libelle: 'Pièces en attente de comptabilisation', detail: 'À passer en comptabilité manuelle', gravite: 'info', nombre: compta[0].pieces_attente, lien: '/compta-reel/attente' });
    ajouter({ cle: 'a-decider', secteur: 'Comptabilité', libelle: 'Factures validées à décider (file FNE)', detail: 'Facture normalisée, comptabilité réelle ou corbeille', gravite: 'info', nombre: compta[0].factures_a_decider, lien: '/comptabilite/facture-fne/a-decider' });
    ajouter({ cle: 'dossiers-anciens', secteur: 'Dossiers', libelle: 'Dossiers ouverts depuis plus de 90 jours', detail: 'Nouveaux ou en cours, à relancer ou clôturer', gravite: 'attention', nombre: dossiersAnciens[0].nb, lien: '/dossiers' });
    ajouter({ cle: 'sans-dossier', secteur: 'Facturation', libelle: 'Factures sans dossier', detail: `Sur ${annee} : rattachement impossible aux dépenses du dossier`, gravite: 'info', nombre: sansDossier[0].nb, montant: sansDossier[0].ttc, lien: '/facturation' });
    ajouter({ cle: 'brouillons', secteur: 'Facturation', libelle: 'Brouillons de facture de plus de 30 jours', detail: 'À valider ou annuler', gravite: 'info', nombre: brouillons[0].nb, montant: brouillons[0].ttc, lien: '/facturation' });
    ajouter({ cle: 'at-expirees', secteur: 'Admissions temporaires', libelle: 'Admissions temporaires expirées', detail: 'Régularisation douanière à faire', gravite: 'critique', nombre: atCautions[0].at_expirees, lien: '/at' });
    ajouter({ cle: 'at-proches', secteur: 'Admissions temporaires', libelle: 'Admissions temporaires expirant sous 30 jours', detail: 'À renouveler ou apurer', gravite: 'attention', nombre: atCautions[0].at_proches, lien: '/at' });
    const ordre: Record<Gravite, number> = { critique: 0, attention: 1, info: 2 };
    anomalies.sort((a, b) => ordre[a.gravite] - ordre[b.gravite]);

    const ac = atCautions[0];
    return {
      annee,
      genereLe: new Date().toISOString(),
      facturation: {
        nb: fa.nb ?? 0, ht: fa.ht ?? 0, tva: fa.tva ?? 0, ttc: fa.ttc ?? 0, encaisse: fa.paye ?? 0, reste: fa.reste ?? 0,
        tauxRecouvrement: fa.ttc > 0 ? Math.round((fa.paye / fa.ttc) * 1000) / 10 : 0,
        balance: balance[0], topDebiteurs,
      },
      fne: {
        normalisees: { nb: fa.nb_fne ?? 0, ht: fa.ht_fne ?? 0, tva: fa.tva_fne ?? 0, ttc: fa.ttc_fne ?? 0 },
        nonNormalisees: { nb: sansFne[0].nb, ttc: sansFne[0].ttc },
        tauxNormalisation: fa.nb > 0 ? Math.round((fa.nb_fne / fa.nb) * 1000) / 10 : 0,
        deciderFile: compta[0].factures_a_decider,
      },
      tva: {
        collectee: fa.tva_fne ?? 0, collecteeToutes: fa.tva ?? 0,
        avoirs: avoirsAnnee[0],
        parMois: mois,
        parTaux: parTaux.map((t: any) => ({ taux: t.taux, ligneTva: t.ligne_tva, nbFactures: t.nb_factures, base: t.base, tva: t.tva })),
      },
      dossiers: {
        parStatut: statuts,
        anciens: dossiersAnciens[0].nb,
        sansFacture: dossiersSansFacture[0].nb,
        enPerte: dossiersPerte.slice(0, 5).map((d: any) => ({ id: d.id, numero: d.numero, factureHt: d.facture_ht, depenses: d.depenses, ecart: d.depenses - d.facture_ht })),
        nbEnPerte: dossiersPerte.length,
      },
      depenses: {
        nb: depAnnee[0].nb, total: depAnnee[0].total, categories: depCategories,
        nonAssociees: depNonAssociees[0], sansDossier: depSansDossier[0],
      },
      comptabilite: compta[0],
      douane: { atExpirees: ac.at_expirees, atProches: ac.at_proches, cautionsEnCours: ac.cautions_en_cours, cautionsMontant: ac.cautions_montant },
      tresorerie: { caisses: tresorerie[0].caisses, banques: tresorerie[0].banques, total: tresorerie[0].caisses + tresorerie[0].banques },
      anomalies,
    };
  }

  /** Liste paginée des factures normalisées de l'année (avec la TVA de chacune). */
  async facturesNormalisees(societeId: string, annee: number, opts: { mois?: number; search?: string; page: number; limit: number }) {
    const debut = new Date(Date.UTC(annee, opts.mois ? opts.mois - 1 : 0, 1));
    const fin = opts.mois ? new Date(Date.UTC(annee, opts.mois, 1)) : new Date(Date.UTC(annee + 1, 0, 1));
    const q = opts.search ? `%${opts.search.replace(/[%_]/g, '')}%` : null;
    const filtre = Prisma.sql`f."societeId" = ${societeId} AND ${FACTURE_VALIDE} AND ${FNE_SAISI} AND f."dateFacture" >= ${debut} AND f."dateFacture" < ${fin}
      ${q ? Prisma.sql`AND (f.numero ILIKE ${q} OR f."numeroNormalise" ILIKE ${q} OR c."raisonSociale" ILIKE ${q})` : Prisma.empty}`;
    const [lignes, total] = await Promise.all([
      prisma.$queryRaw<any[]>`SELECT f.id, f.numero, f."dateFacture", f."numeroNormalise", c."raisonSociale" AS client,
          f."montantHT"::float8 AS ht, f."montantTVA"::float8 AS tva, f."montantTTC"::float8 AS ttc, f."resteAPayer"::float8 AS reste, f.statut::text AS statut,
          (SELECT count(*)::int FROM lignes_factures l WHERE l."factureId" = f.id AND (l."estTVA" OR l."montantTVA" > 0)) AS nb_lignes_tva
        FROM factures f JOIN clients c ON c.id = f."clientId" WHERE ${filtre}
        ORDER BY f."dateFacture" DESC, f.numero DESC LIMIT ${opts.limit} OFFSET ${(opts.page - 1) * opts.limit}`,
      prisma.$queryRaw<any[]>`SELECT count(*)::int AS nb, coalesce(sum(f."montantTVA"),0)::float8 AS tva, coalesce(sum(f."montantHT"),0)::float8 AS ht, coalesce(sum(f."montantTTC"),0)::float8 AS ttc
        FROM factures f JOIN clients c ON c.id = f."clientId" WHERE ${filtre}`,
    ]);
    return { lignes: lignes.map((l) => ({ ...l, ht: num(l.ht), tva: num(l.tva), ttc: num(l.ttc), reste: num(l.reste) })), total: total[0].nb, totaux: total[0] };
  }
}
