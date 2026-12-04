'use client';

import { buildDocumentHtml } from './documents';
import api from './api';
import { useAuthStore } from '@/stores/authStore';

export interface SocieteBranding {
  logo?: string | null;
  signature?: string | null;
  cachet?: string | null;
  raisonSociale?: string | null;
  slogan?: string | null;
  adresse?: string | null;
  ville?: string | null;
  pays?: string | null;
  telephone?: string | null;
  mobile?: string | null;
  email?: string | null;
  rccm?: string | null;
  ncc?: string | null;
  mentionLegale?: string | null;
}
let societeBrandingCache: SocieteBranding | null = null;
let societeBrandingUserId: string | null = null;

/** À appeler après modification de la signature / du cachet de l'utilisateur ou de la société. */
export function resetSocieteBranding() {
  societeBrandingCache = null;
}

/** Identité de la société + signature et cachet de l'utilisateur connecté (repli : signature de la société). */
export async function getSocieteBranding(): Promise<SocieteBranding> {
  const userId = useAuthStore.getState().user?.id || null;
  if (societeBrandingCache && societeBrandingUserId === userId) return societeBrandingCache;
  const [soc, moi] = await Promise.allSettled([api.get('/parametres/societe'), api.get('/utilisateurs/moi/signature')]);
  const s = soc.status === 'fulfilled' ? soc.value.data.data : null;
  const m = moi.status === 'fulfilled' ? moi.value.data.data : null;
  societeBrandingCache = s ? {
    logo: s.logo, signature: m?.signature || s.signature, cachet: m?.cachet || null,
    raisonSociale: s.raisonSociale, slogan: s.slogan,
    adresse: s.adresse, ville: s.ville, pays: s.pays,
    telephone: s.telephone, mobile: s.mobile, email: s.email,
    rccm: s.rccm, ncc: s.ncc, mentionLegale: s.mentionLegale,
  } : { signature: m?.signature || null, cachet: m?.cachet || null };
  societeBrandingUserId = userId;
  return societeBrandingCache;
}

// Utilisée par les documents de dotation et d'admission temporaire (les factures, proformas et offres n'inventent aucune information : cf. documents.ts).
export function brandIdentity(branding?: SocieteBranding) {
  const nom = branding?.raisonSociale || 'GBTRANS SARL';
  const slogan = branding?.slogan || 'Transit · Douane · Logistique';
  const adresseComplete = branding?.adresse || "Cocody Angré 7ème Tranche, Abidjan — Côte d'Ivoire";
  const telephone = branding?.telephone || branding?.mobile || '+225 27 20 00 00 00';
  const email = branding?.email || 'contact@gbtrans.ci';
  const rccm = branding?.rccm || 'CI-ABJ-2018-B-12345';
  const ncc = branding?.ncc || '1812345 Z';
  return { nom, slogan, adresseComplete, telephone, email, rccm, ncc };
}

interface LigneDoc {
  categorie?: string;
  designation: string;
  quantite?: number;
  prixUnitaire?: number;
  montant: number;
  estTVA?: boolean;
  /** Taux de TVA appliqué à la ligne (0 ou absent : pas de TVA sur la ligne). */
  tauxTVA?: number;
  /** Unité de la ligne (forfait, camion, jour…), affichée sur l'offre. */
  unite?: string;
}

interface DocData {
  type: 'PROFORMA' | 'FACTURE' | 'OFFRE';
  /** Mise en page d'une facture : 'PROFORMA' = format proforma, sinon version actuelle. */
  modele?: string;
  numero: string;
  date: string;
  /** Date d'échéance (facture), déjà formatée. */
  dateEcheance?: string;
  /** Délai de règlement en jours entre l'émission et l'échéance. */
  delaiJours?: number;
  /** Statut de la facture (BROUILLON, VALIDEE, PAYEE...). */
  statut?: string;
  client: string;
  clientAdresse?: string;
  clientTelephone?: string;
  clientEmail?: string;
  clientNcc?: string;
  clientPays?: string;
  dossierNumero?: string;
  /** Numéro de facture normalisée (FNE) délivré par la DGI (champ « N° facture normalisée » de la facture). */
  numeroFne?: string;
  titre?: string;
  afficherSignature?: boolean;
  fobUnitaire?: number;
  fretUnitaire?: number;
  assurance?: number;
  fraisDivers?: number;
  nombreUnites?: number;
  valeurCAF?: number;
  montantHT: number;
  montantTVA: number;
  montantTTC: number;
  montantPrestation?: number;
  tvaPrestation?: number;
  acompte?: number;
  resteAPayer?: number;
  /** Offre commerciale : date limite de validité (jj/mm/aaaa), durée en jours, version, statut, textes libres. */
  dateValidite?: string;
  delaiValiditeJours?: number;
  version?: number;
  statutLibelle?: string;
  description?: string;
  conditions?: string;
  observations?: string;
  lignes: LigneDoc[];
}


/** Données d'une facture (réponse de l'API, avec ses lignes) pour le PDF et l'impression. */
export function buildFactureDocData(f: any): DocData {
  const emission = new Date(f.dateFacture);
  const echeance = f.dateEcheance ? new Date(f.dateEcheance) : null;
  const d = f.dossier;
  return {
    type: 'FACTURE',
    modele: f.modele,
    numero: f.numero,
    statut: f.statut,
    date: emission.toLocaleDateString('fr-FR'),
    dateEcheance: echeance ? echeance.toLocaleDateString('fr-FR') : undefined,
    delaiJours: echeance ? Math.max(0, Math.round((echeance.getTime() - emission.getTime()) / 86400000)) : undefined,
    client: f.client?.raisonSociale || '',
    clientAdresse: f.client?.adresse || undefined,
    clientTelephone: f.client?.telephone || f.client?.mobile || undefined,
    clientEmail: f.client?.email || undefined,
    clientNcc: f.client?.ncc || undefined,
    clientPays: f.client?.pays || undefined,
    dossierNumero: d?.numeroPhysique || d?.numero,
    numeroFne: f.numeroNormalise ? String(f.numeroNormalise) : undefined,
    titre: f.titre || f.objet || undefined,
    afficherSignature: !!f.afficherSignature,
    montantHT: Number(f.montantHT),
    montantTVA: Number(f.montantTVA),
    montantTTC: Number(f.montantTTC),
    montantPrestation: f.montantPrestation ? Number(f.montantPrestation) : undefined,
    tvaPrestation: f.tvaPrestation ? Number(f.tvaPrestation) : undefined,
    acompte: Number(f.acompte) || undefined,
    resteAPayer: Number(f.resteAPayer) || undefined,
    lignes: (f.lignes || []).map((l: any) => ({
      categorie: l.categorie || '',
      designation: l.designation,
      quantite: Number(l.quantite || 1),
      prixUnitaire: Number(l.prixUnitaire || 0),
      // Montant HT de la ligne tel que calculé par le serveur (quantité × prix), cohérent avec les totaux.
      montant: Number(l.montantHT ?? Number(l.prixUnitaire || 0) * Number(l.quantite || 1)),
      estTVA: !!l.estTVA,
      tauxTVA: l.tauxTVA != null ? Number(l.tauxTVA) : undefined,
    })),
  };
}

/** Données d'une offre commerciale (réponse de l'API, avec ses lignes) pour le PDF et l'impression. */
export function buildOffreDocData(o: any): DocData {
  const emission = new Date(o.dateOffre);
  const validite = o.dateValidite ? new Date(o.dateValidite) : null;
  const STATUTS: Record<string, string> = { BROUILLON: 'Brouillon', ENVOYEE: 'Envoyée', ACCEPTEE: 'Acceptée', REFUSEE: 'Refusée', EXPIREE: 'Expirée', TRANSFORMEE: 'Transformée', ANNULEE: 'Annulée' };
  return {
    type: 'OFFRE',
    numero: o.numero,
    date: emission.toLocaleDateString('fr-FR'),
    dateValidite: validite ? validite.toLocaleDateString('fr-FR') : undefined,
    delaiValiditeJours: validite ? Math.max(0, Math.round((validite.getTime() - emission.getTime()) / 86400000)) : undefined,
    version: o.version || undefined,
    statutLibelle: STATUTS[o.statut] || undefined,
    client: o.client?.raisonSociale || '',
    clientAdresse: o.client?.adresse || undefined,
    clientTelephone: o.client?.telephone || o.client?.mobile || undefined,
    clientEmail: o.client?.email || undefined,
    clientNcc: o.client?.ncc || undefined,
    clientPays: o.client?.pays || undefined,
    dossierNumero: o.dossier?.numeroPhysique || o.dossier?.numero,
    titre: o.objet || undefined,
    description: o.description || undefined,
    conditions: o.conditions || undefined,
    observations: o.observations || undefined,
    afficherSignature: true,
    montantHT: Number(o.montantHT),
    montantTVA: Number(o.montantTVA),
    montantTTC: Number(o.montantTTC),
    lignes: (o.lignes || []).map((l: any) => ({
      designation: l.designation,
      quantite: Number(l.quantite || 1),
      unite: l.unite || undefined,
      prixUnitaire: Number(l.prixUnitaire || 0),
      montant: Number(l.montantHT ?? Number(l.prixUnitaire || 0) * Number(l.quantite || 1)),
      tauxTVA: l.tauxTVA != null ? Number(l.tauxTVA) : undefined,
    })),
  };
}

/** HTML du document (proforma, offre ou facture) : même fonction pour l'aperçu, le PDF et l'impression. */
export function buildProformaHtml(data: DocData, _qrDataUrl?: string, branding?: SocieteBranding): string {
  return buildDocumentHtml(data, branding);
}

const LIBELLE_DOC: Record<DocData['type'], string> = { PROFORMA: 'Proforma', FACTURE: 'Facture', OFFRE: 'Offre' };

function buildElement(data: DocData, branding?: SocieteBranding): HTMLDivElement {
  const div = document.createElement('div');
  div.style.cssText = 'width:210mm;background:#fff;';
  div.innerHTML = buildDocumentHtml(data, branding);
  return div;
}

export async function downloadPDF(data: DocData) {
  const html2pdf = (await import('html2pdf.js')).default;

  const branding = await getSocieteBranding();
  const element = buildElement(data, branding);
  document.body.appendChild(element);

  const filename = `${LIBELLE_DOC[data.type]}_${data.numero.replace(/\//g, '-')}.pdf`;

  try {
    await html2pdf()
      .set({
        margin: 0,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(element)
      .save();
  } finally {
    document.body.removeChild(element);
  }
}

export async function printDocument(data: DocData) {
  const branding = await getSocieteBranding();
  const label = LIBELLE_DOC[data.type];

  const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>${label} ${data.numero.replace(/</g, '&lt;')}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" />
<style>
  @page { size: A4; margin: 0; }
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { background:#fff; }
  @media print { body { -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; } }
</style></head>
<body>${buildDocumentHtml(data, branding)}</body></html>`;

  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  setTimeout(() => win.print(), 600);
  return true;
}

export { type DocData };
