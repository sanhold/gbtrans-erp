import { montantEnLettres } from './montantEnLettres';
import type { DocData, SocieteBranding } from './generatePDF';

/**
 * Documents imprimables (facture proforma, offre commerciale, facture) : un seul style, commun aux trois.
 * Le HTML produit est autonome (feuille de style incluse, toutes les règles sont limitées à `.doc-ets`) :
 * il sert à l'aperçu à l'écran, au PDF téléchargé et à l'impression.
 */

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const milliers = (t: string) => t.replace(/[\u202f\u00a0]/g, '\u00a0');
const fmt = (n: unknown) => (n != null ? milliers(new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Number(n))) : '0');
const fmtQte = (n: unknown) => milliers(new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 }).format(Number(n ?? 1)));

/** Identité de la société telle qu'elle est renseignée : une information absente n'est jamais remplacée par une valeur inventée. */
export function identiteSociete(branding?: SocieteBranding) {
  const nom = branding?.raisonSociale || 'GBTRANS SARL';
  const slogan = branding?.slogan || '';
  const adresse = branding?.adresse || '';
  const contact = [branding?.telephone || branding?.mobile || '', branding?.email || ''].filter(Boolean).join(' · ');
  return { nom, slogan, adresse, contact, rccm: branding?.rccm || '', ncc: branding?.ncc || '' };
}

const STATUTS_FACTURE: Record<string, [string, 'ok' | 'attente' | 'alerte' | 'neutre']> = {
  BROUILLON: ['Brouillon', 'neutre'], VALIDEE: ['Validée', 'ok'], ENVOYEE: ['Envoyée', 'ok'], PAYEE: ['Payée', 'ok'],
  PARTIELLEMENT_PAYEE: ['Partiellement payée', 'attente'], EN_RETARD: ['En retard', 'alerte'], ANNULEE: ['Annulée', 'neutre'], CONTENTIEUX: ['Contentieux', 'alerte'],
};

const CSS = `
.doc-ets, .doc-ets * { box-sizing: border-box; }
.doc-ets { display: flex; flex-direction: column; position: relative; width: 210mm; min-height: 296mm; padding: 28px 52px 14px; margin: 0; background: #fff; color: #1b2a41;
  font-family: 'Inter', 'Segoe UI', Arial, sans-serif; font-size: 12px; line-height: 1.35; text-align: left; font-kerning: none; font-feature-settings: 'calt' 0, 'kern' 0; text-rendering: geometricPrecision; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc-ets .barre { position: absolute; top: 0; left: 0; right: 0; height: 11px; background: linear-gradient(90deg, #1b2a41 0 74%, #e07b1a 74% 100%); }
.doc-ets .entete { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; padding-bottom: 12px; border-bottom: 1px solid #1b2a41; }
.doc-ets .ident { display: flex; gap: 12px; align-items: flex-start; }
.doc-ets .ident img { width: 52px; height: 52px; object-fit: contain; flex-shrink: 0; }
.doc-ets .nom { font-size: 32px; font-weight: 700; letter-spacing: .02em; line-height: 1.05; }
.doc-ets .slogan { margin-top: 6px; font-size: 12.5px; font-weight: 600; color: #e07b1a; }
.doc-ets .coord { margin-top: 10px; font-size: 11px; color: #5b6b7a; line-height: 1.55; }
.doc-ets .titre { text-align: right; flex-shrink: 0; }
.doc-ets .titre h1 { margin: 0; font-size: 23px; font-weight: 700; letter-spacing: .07em; line-height: 1.25; }
.doc-ets .badge { display: inline-block; margin-top: 11px; background: #e07b1a; color: #fff; font-weight: 700; font-size: 12.5px; padding: 6px 13px; border-radius: 8px; letter-spacing: .02em; }
.doc-ets .pastille { display: inline-flex; align-items: center; gap: 6px; margin-top: 11px; margin-right: 8px; font-size: 9.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; border-radius: 20px; padding: 5px 11px; vertical-align: top; border: 1px solid; }
.doc-ets .pastille::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.doc-ets .pastille.ok { color: #1c7c54; background: #e6f5ee; border-color: #bfe3d0; }
.doc-ets .pastille.attente { color: #b4600f; background: #fff7ef; border-color: #f3d3b0; }
.doc-ets .pastille.alerte { color: #b3261e; background: #fdecea; border-color: #f5c2bd; }
.doc-ets .pastille.neutre { color: #5b6b7a; background: #eef1f4; border-color: #d9e0e7; }
.doc-ets .meta { margin-top: 10px; font-size: 11.5px; color: #5b6b7a; line-height: 1.7; }
.doc-ets .meta b { color: #1b2a41; font-weight: 700; margin-left: 6px; }
.doc-ets .rangee { display: flex; gap: 14px; margin-top: 12px; align-items: stretch; }
.doc-ets .boite { flex: 1; border: 1px solid #e3e8ef; border-radius: 10px; padding: 10px 16px; break-inside: avoid; }
.doc-ets .etiquette { font-size: 9px; font-weight: 700; letter-spacing: .13em; text-transform: uppercase; color: #e07b1a; }
.doc-ets .kv { display: flex; justify-content: space-between; gap: 10px; padding: 2.5px 0; font-size: 11.5px; color: #5b6b7a; border-bottom: 1px dotted #d4dbe4; }
.doc-ets .kv:last-child { border-bottom: 0; }
.doc-ets .kv b { color: #1b2a41; font-weight: 700; }
.doc-ets .kv.caf { border-top: 1px solid #1b2a41; margin-top: 4px; padding-top: 7px; border-bottom: 0; }
.doc-ets .kv.caf span { font-weight: 700; color: #1b2a41; }
.doc-ets .kv.caf b { font-size: 15px; }
.doc-ets .client .nom2 { margin-top: 5px; font-size: 15px; font-weight: 700; }
.doc-ets .client .ligne { font-size: 11.5px; line-height: 1.4; }
.doc-ets .note { margin-top: 7px; font-size: 10px; font-style: italic; color: #8a97a6; }
.doc-ets .objet { margin-top: 13px; padding-bottom: 5px; border-bottom: 1px solid #1b2a41; font-size: 13px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; }
.doc-ets .description { margin-top: 8px; font-size: 11px; color: #5b6b7a; line-height: 1.5; white-space: pre-line; }
.doc-ets table.lignes { width: 100%; margin-top: 10px; border-collapse: separate; border-spacing: 0; border: 1px solid #e3e8ef; border-radius: 8px; }
.doc-ets .lignes thead th:first-child { border-top-left-radius: 7px; }
.doc-ets .lignes thead th:last-child { border-top-right-radius: 7px; }
.doc-ets .lignes tbody tr:last-child td:first-child { border-bottom-left-radius: 7px; }
.doc-ets .lignes tbody tr:last-child td:last-child { border-bottom-right-radius: 7px; }
.doc-ets .lignes th { background: #c8d6e8; font-size: 9.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; text-align: left; padding: 8px 10px; }
.doc-ets .lignes td { padding: 2.5px 10px; font-size: 11px; vertical-align: top; }
.doc-ets .lignes tr { break-inside: avoid; }
.doc-ets .lignes tr.l:nth-child(even) td { background: #f7f9fb; }
.doc-ets .lignes .n { width: 30px; color: #8a97a6; font-size: 10.5px; }
.doc-ets .lignes .d, .doc-ets .lignes th.d { text-align: left; }
.doc-ets .lignes .m, .doc-ets .lignes th.m { text-align: right; font-weight: 700; white-space: nowrap; }
.doc-ets .lignes .c, .doc-ets .lignes th.c { text-align: center; color: #5b6b7a; white-space: nowrap; }
.doc-ets .lignes .p, .doc-ets .lignes th.p { text-align: right; color: #5b6b7a; white-space: nowrap; }
.doc-ets .lignes tr.rub td { padding: 5px 10px 3px; font-size: 10.5px; font-weight: 700; letter-spacing: .1em; color: #e07b1a; border-top: 1px solid #e3e8ef; }
.doc-ets .lignes tr.st td { background: #eef2f6; font-size: 11px; color: #5b6b7a; text-align: right; padding: 4px 10px; }
.doc-ets .lignes tr.st td b { color: #1b2a41; }
.doc-ets .lignes tr.st td.m { color: #1b2a41; }
.doc-ets .tva { display: inline-block; margin-left: 8px; font-size: 8.5px; font-weight: 600; color: #e07b1a; border: 1px solid #e07b1a; border-radius: 10px; padding: 1px 7px; vertical-align: 1px; }
.doc-ets .qpu { margin-left: 8px; font-size: 9.5px; font-weight: 500; color: #8a97a6; white-space: nowrap; }
.doc-ets .bas { display: flex; gap: 14px; margin-top: 10px; align-items: stretch; break-inside: avoid; }
.doc-ets .lettres { flex: 1; border: 1px solid #e3e8ef; border-radius: 10px; padding: 12px 16px; display: flex; flex-direction: column; }
.doc-ets .lettres p { margin: 7px 0 0; font-size: 12px; font-style: italic; font-weight: 700; line-height: 1.5; }
.doc-ets .reglement { margin-top: 8px; font-size: 10.5px; color: #5b6b7a; line-height: 1.5; }
.doc-ets .reglement b { color: #1b2a41; }
.doc-ets .totaux { width: 282px; border: 1px solid #e3e8ef; border-radius: 10px; overflow: hidden; }
.doc-ets .totaux .t { display: flex; justify-content: space-between; padding: 6px 14px; font-size: 11.5px; color: #5b6b7a; border-bottom: 1px solid #e3e8ef; }
.doc-ets .totaux .t b { color: #1b2a41; }
.doc-ets .totaux .ttc { display: flex; justify-content: space-between; align-items: center; padding: 9px 14px; background: #1b2a41; color: #fff; font-weight: 800; font-size: 13px; letter-spacing: .03em; }
.doc-ets .totaux .ttc b { color: #f39a3f; font-size: 16px; }
.doc-ets .totaux .reste { display: flex; justify-content: space-between; align-items: center; padding: 8px 14px; background: #fff4e8; color: #b4600f; font-weight: 800; font-size: 12.5px; }
.doc-ets .totaux .reste b { font-size: 15px; }
.doc-ets .deux { display: flex; gap: 14px; margin-top: 12px; break-inside: avoid; }
.doc-ets .texte { margin: 6px 0 0; padding: 0; font-size: 11px; line-height: 1.55; color: #33434f; white-space: pre-line; }
.doc-ets ul.texte { white-space: normal; list-style: disc; }
.doc-ets ul.texte li { margin: 2px 0 0 14px; }
.doc-ets .signature { margin-top: auto; padding-top: 8px; display: flex; justify-content: flex-end; }
.doc-ets .signature .cadre { width: 100%; text-align: center; }
.doc-ets .signature .vide { height: 40px; display: flex; align-items: flex-end; justify-content: center; gap: 8px; }
.doc-ets .signature .vide img { max-height: 38px; max-width: 120px; object-fit: contain; }
.doc-ets .signature .legende { border-top: 1px solid #1b2a41; padding-top: 5px; font-size: 9.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #5b6b7a; }
.doc-ets .accord { flex: 1.4; border: 1px dashed #b9c4d2; border-radius: 10px; padding: 12px 16px; }
.doc-ets .accord .saisie { margin-top: 8px; font-size: 11px; color: #5b6b7a; line-height: 2.1; }
.doc-ets .accord .tiret { display: inline-block; border-bottom: 1px solid #b9c4d2; width: 120px; vertical-align: bottom; margin-left: 6px; }
.doc-ets .pied { margin-top: auto; padding-top: 9px; text-align: center; font-size: 9.5px; color: #8a97a6; line-height: 1.6; border-top: 1px solid #e3e8ef; }
.doc-ets .pied b { color: #5b6b7a; font-weight: 600; }
.doc-ets .espace { flex: 1 0 6px; }
`;

/** Ajoute des jours à une date « jj/mm/aaaa » (renvoie '' si la date est illisible). */
function ajouterJours(dateFr: string, jours: number): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateFr || '');
  if (!m) return '';
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]) + jours);
  return d.toLocaleDateString('fr-FR');
}

function groupes(lignes: DocData['lignes']) {
  const ordre: string[] = [];
  for (const l of lignes) { const c = l.categorie || ''; if (!ordre.includes(c)) ordre.push(c); }
  return ordre.map(cat => ({ cat, lignes: lignes.filter(l => (l.categorie || '') === cat) }));
}

/** Tableau « désignation / montant » regroupé par rubriques, avec sous-totaux (proforma et facture). */
function tableauRubriques(data: DocData): string {
  let n = 0;
  let corps = '';
  const gs = groupes(data.lignes);
  for (const g of gs) {
    if (g.cat) corps += `<tr class="rub"><td colspan="3">${esc(g.cat)}</td></tr>`;
    for (const l of g.lignes) {
      n++;
      const qpu = l.quantite != null && Number(l.quantite) !== 1 && l.prixUnitaire ? `<span class="qpu">${fmtQte(l.quantite)} × ${fmt(l.prixUnitaire)}</span>` : '';
      corps += `<tr class="l"><td class="n">${n}</td><td class="d">${esc(l.designation)}${l.estTVA ? '<span class="tva">TVA</span>' : ''}${qpu}</td><td class="m">${fmt(l.montant)}</td></tr>`;
    }
    if (g.cat) corps += `<tr class="st"><td colspan="2">Sous-total <b>${esc(g.cat)}</b></td><td class="m">${fmt(g.lignes.reduce((s, l) => s + l.montant, 0))}</td></tr>`;
  }
  return `<table class="lignes"><thead><tr><th class="n">N°</th><th class="d">Désignation</th><th class="m">Montant</th></tr></thead><tbody>${corps}</tbody></table>`;
}

/** Tableau détaillé de l'offre : quantité, unité, prix unitaire, TVA, montant HT. */
function tableauOffre(data: DocData): string {
  const corps = data.lignes.map((l, i) => {
    const tva = l.tauxTVA && l.tauxTVA > 0 ? `${fmtQte(l.tauxTVA)} %` : '—';
    return `<tr class="l"><td class="n">${i + 1}</td><td class="d">${esc(l.designation)}</td><td class="c">${fmtQte(l.quantite ?? 1)}</td><td class="c">${esc((l.unite || '').toLowerCase())}</td><td class="p">${fmt(l.prixUnitaire ?? l.montant)}</td><td class="c">${tva}</td><td class="m">${fmt(l.montant)}</td></tr>`;
  }).join('');
  return `<table class="lignes"><thead><tr><th class="n">N°</th><th class="d">Désignation</th><th class="c">Qté</th><th class="c">Unité</th><th class="p">P.U.</th><th class="c">TVA</th><th class="m">Montant HT</th></tr></thead><tbody>${corps}</tbody></table>`;
}

function boiteClient(data: DocData, etiquette: string, note = ''): string {
  const lignes = [data.clientAdresse, data.clientTelephone, data.clientEmail, data.clientNcc ? `N° contribuable : ${data.clientNcc}` : '', data.clientPays].filter(Boolean) as string[];
  return `<div class="boite client"><div class="etiquette">${etiquette}</div><div class="nom2">${esc(data.client)}</div>${lignes.map(l => `<div class="ligne">${esc(l)}</div>`).join('')}${note ? `<div class="note">${note}</div>` : ''}</div>`;
}

function boiteFob(data: DocData): string {
  const kv = (l: string, v: number | string) => `<div class="kv"><span>${l}</span><b>${typeof v === 'number' ? fmt(v) : v}</b></div>`;
  return `<div class="boite">${kv('FOB (Unitaire)', data.fobUnitaire || 0)}${kv('FRET (Unitaire)', data.fretUnitaire || 0)}${kv('Assurance', data.assurance || 0)}${kv('Frais divers', data.fraisDivers || 0)}${kv('Nbre unités', data.nombreUnites || 1)}<div class="kv caf"><span>Valeur CAF</span><b>${fmt(data.valeurCAF || 0)}</b></div></div>`;
}

function blocSignature(data: DocData, branding: SocieteBranding | undefined, legende: string): string {
  const images = data.afficherSignature
    ? `${branding?.signature ? `<img src="${esc(branding.signature)}" alt="" />` : ''}${branding?.cachet ? `<img src="${esc(branding.cachet)}" alt="" />` : ''}`
    : '';
  return `<div class="signature"><div class="cadre"><div class="vide">${images}</div><div class="legende">${legende}</div></div></div>`;
}

/** Construit le document (proforma, offre ou facture) : HTML autonome, prêt pour l'écran, le PDF et l'impression. */
export function buildDocumentHtml(data: DocData, branding?: SocieteBranding): string {
  const id = identiteSociete(branding);
  const offre = data.type === 'OFFRE';
  const facture = data.type === 'FACTURE';
  const proforma = data.type === 'PROFORMA';
  const aFob = !!(data.fobUnitaire || data.fretUnitaire || data.assurance || data.valeurCAF);
  const statut = facture && data.statut ? STATUTS_FACTURE[data.statut] : undefined;

  const titre = offre ? 'OFFRE COMMERCIALE' : facture ? 'FACTURE' : 'FACTURE PROFORMA';
  const meta = [
    data.dossierNumero ? `Dossier :<b>${esc(data.dossierNumero)}</b>` : '',
    `${facture ? 'Date d’émission' : 'Date'} :<b>${esc(data.date)}</b>`,
    facture && data.numeroFne ? `N° FNE :<b>${esc(data.numeroFne)}</b>` : '',
  ].filter(Boolean).join('<br/>');

  const coordonnees = [id.adresse, id.contact].filter(Boolean).map(esc).join('<br/>');
  const entete = `
<div class="barre"></div>
<div class="entete">
  <div class="ident">${branding?.logo ? `<img src="${esc(branding.logo)}" alt="" />` : ''}<div>
    <div class="nom">${esc(id.nom)}</div>
    ${id.slogan ? `<div class="slogan">${esc(id.slogan)}</div>` : ''}
    ${coordonnees ? `<div class="coord">${coordonnees}</div>` : ''}
  </div></div>
  <div class="titre">
    <h1>${titre}</h1>
    ${statut ? `<span class="pastille ${statut[1]}">${statut[0]}</span>` : ''}<span class="badge">N° ${esc(data.numero)}</span>
    <div class="meta">${meta}</div>
  </div>
</div>`;

  // Rangée d'encadrés : informations propres au document + client
  let gauche = '';
  if (offre) {
    const valide = data.dateValidite ? `<div class="kv"><span>Valable jusqu’au</span><b style="color:#e07b1a">${esc(data.dateValidite)}</b></div>` : '';
    gauche = `<div class="boite"><div class="etiquette">L’offre en bref</div><div style="margin-top:5px">${valide}${data.delaiValiditeJours ? `<div class="kv"><span>Durée de validité</span><b>${data.delaiValiditeJours} jours</b></div>` : ''}${data.version ? `<div class="kv"><span>Version</span><b>v${data.version}</b></div>` : ''}${data.statutLibelle ? `<div class="kv"><span>Statut</span><b>${esc(data.statutLibelle)}</b></div>` : ''}</div></div>`;
  } else if (facture && !(data.modele === 'PROFORMA' && aFob)) {
    const conditions = data.delaiJours != null ? (data.delaiJours > 0 ? `${data.delaiJours} jours net` : 'À réception') : '';
    gauche = `<div class="boite"><div class="etiquette">Règlement</div><div style="margin-top:5px">${data.dateEcheance ? `<div class="kv"><span>Échéance</span><b>${esc(data.dateEcheance)}</b></div>` : ''}${conditions ? `<div class="kv"><span>Conditions</span><b>${conditions}</b></div>` : ''}<div class="kv"><span>Mode</span><b>Virement bancaire</b></div><div class="kv"><span>Référence à indiquer</span><b>${esc(data.numero)}</b></div></div></div>`;
  } else if (aFob) {
    gauche = boiteFob(data);
  }
  const jusquau = proforma ? ajouterJours(data.date, 30) : '';
  const noteClient = proforma ? `Offre valable 30 jours à compter de la date d’émission${jusquau ? `, soit jusqu’au ${jusquau}` : ''}.` : '';
  const rangee = `<div class="rangee">${gauche}${boiteClient(data, offre ? 'Offre adressée à' : facture ? 'Facturé à' : 'Client', noteClient)}</div>`;

  const objet = data.titre ? `<div class="objet">${esc(data.titre)}</div>` : '';
  const description = offre && data.description ? `<div class="description">${esc(data.description)}</div>` : '';
  const tableau = offre ? tableauOffre(data) : tableauRubriques(data);

  const libelleLettres = offre ? 'Arrêtée la présente offre à la somme de :' : 'Arrêtée à la présente facture à la somme de :';
  const reglement = facture
    ? `<div class="reglement">Règlement à l’ordre de <b>${esc(id.nom)}</b>, en indiquant le n° de facture en référence.</div>${blocSignature(data, branding, 'Le Directeur — cachet &amp; signature')}`
    : '';
  const totaux = `<div class="totaux"><div class="t"><span>TOTAL HT</span><b>${fmt(data.montantHT)}</b></div><div class="t"><span>TOTAL TVA</span><b>${fmt(data.montantTVA)}</b></div><div class="ttc"><span>TOTAL TTC</span><b>${fmt(data.montantTTC)}</b></div>${facture && data.acompte ? `<div class="t" style="border-top:0;border-bottom:1px solid #e3e8ef"><span>Acompte reçu</span><b>− ${fmt(data.acompte)}</b></div>` : ''}${facture && data.resteAPayer ? `<div class="reste"><span>Reste à payer</span><b>${fmt(data.resteAPayer)}</b></div>` : ''}</div>`;
  const bas = `<div class="bas"><div class="lettres"><div class="etiquette">${libelleLettres}</div><p>${esc(montantEnLettres(data.montantTTC))}</p>${reglement}</div>${totaux}</div>`;

  let complement = '';
  if (offre) {
    const conditions = (data.conditions || '').trim();
    complement = `<div class="deux"><div class="boite"><div class="etiquette">Conditions</div><div class="texte">${esc(conditions || `Offre valable ${data.delaiValiditeJours || 30} jours à compter de sa date d’émission.`)}</div>${data.observations ? `<div class="etiquette" style="margin-top:8px">Observations</div><div class="texte">${esc(data.observations)}</div>` : ''}</div>
<div class="accord"><div class="etiquette">Bon pour accord</div><div class="saisie">Nom et fonction :<span class="tiret"></span><br/>Date :<span class="tiret" style="width:70px"></span> Signature et cachet :</div></div></div>
${blocSignature(data, branding, 'Le Responsable — cachet &amp; signature')}`;
  } else if (proforma && data.afficherSignature) {
    complement = blocSignature(data, branding, 'Le Responsable');
  }

  const defaut = offre
    ? `Offre commerciale${data.dateValidite ? ` valable jusqu’au ${esc(data.dateValidite)}` : ''} — prix en Francs CFA. Elle devient ferme après acceptation écrite (« bon pour accord »).`
    : facture
      ? `Facture définitive. Toute réclamation doit être formulée sous 8 jours. Règlement par virement bancaire à l’ordre de ${esc(id.nom)}.`
      : `Facture proforma — non valable pour dédouanement. Établie sous réserve d’acceptation. Règlement par virement bancaire à l’ordre de ${esc(id.nom)}.`;
  const legal = [id.adresse, id.rccm ? `RCCM ${id.rccm}` : '', id.ncc ? `CC ${id.ncc}` : '', branding?.email || ''].filter(Boolean).map(esc).join(' — ');
  const pied = `<div class="pied">${branding?.mentionLegale ? esc(branding.mentionLegale) : defaut}<br/><b>${esc(id.nom)}</b>${legal ? ` — ${legal}` : ''}</div>`;

  return `<div class="doc-ets"><style>${CSS}</style>${entete}${rangee}${objet}${description}${tableau}${bas}${complement}<div class="espace"></div>${pied}</div>`;
}
