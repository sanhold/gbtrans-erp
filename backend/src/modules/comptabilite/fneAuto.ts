import { Prisma } from '@prisma/client';

/**
 * Facture normalisée automatique : dès qu'un N° de facture normalisée est saisi sur une facture (validée ou plus),
 * elle entre dans « Facture FNE Comptabilité » avec ce numéro, décidée « facture normalisée », et sa pièce est
 * créée dans les pièces à comptabiliser (Compta Manuelle). Même résultat que la décision manuelle de la file.
 *
 * - déjà « facture normalisée » ou « recevable » : on met simplement le numéro à jour (et on passe en « facture normalisée ») ;
 * - en corbeille : la saisie du numéro la remet en circuit (nouvelle décision + pièce) ;
 * - brouillon ou annulée : rien (la file ne contient que des transactions valides) — voir `valider` pour le brouillon.
 * Numéro vidé : le numéro de la décision est effacé, la décision et la pièce restent.
 */
export async function normaliserFactureAuto(tx: Prisma.TransactionClient, societeId: string, factureId: string, auteur: string | null) {
  const f = await tx.facture.findFirst({
    where: { id: factureId, societeId },
    select: { id: true, numero: true, statut: true, numeroNormalise: true, montantTTC: true, dateFacture: true, client: { select: { raisonSociale: true } } },
  });
  if (!f || f.statut === 'BROUILLON' || f.statut === 'ANNULEE') return { cree: false };
  const fne = (f.numeroNormalise || '').trim().slice(0, 50);

  const decision = await tx.decisionFne.findFirst({ where: { factureId: f.id, societeId } });
  if (decision && decision.statut !== 'CORBEILLE') {
    if (!fne) {
      if (decision.statut === 'FACTURE_NORMALISEE') await tx.decisionFne.update({ where: { id: decision.id }, data: { numeroFne: null } });
      return { cree: false };
    }
    await tx.decisionFne.update({ where: { id: decision.id }, data: { statut: 'FACTURE_NORMALISEE', numeroFne: fne } });
    return { cree: false };
  }
  if (!fne) return { cree: false };

  if (decision) await tx.decisionFne.delete({ where: { id: decision.id } }); // sortie de la corbeille
  const ea = await tx.ecritureEnAttente.create({
    data: {
      societeId, source: 'FACTURE', factureId: f.id,
      libelle: `Facture ${f.numero}${f.client ? ` — ${f.client.raisonSociale}` : ''}`.slice(0, 500),
      montant: f.montantTTC, dateOperation: f.dateFacture, createurNom: auteur,
    },
  });
  await tx.decisionFne.create({
    data: { societeId, source: 'FACTURE', factureId: f.id, statut: 'FACTURE_NORMALISEE', numeroFne: fne, decidePar: auteur ? `${auteur} (auto)` : 'Auto', ecritureAttenteId: ea.id },
  });
  return { cree: true };
}
