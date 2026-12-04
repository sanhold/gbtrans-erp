-- Dépenses du dossier associées à une facture (justification refacturée, hors lignes de facture).
-- Colonne facultative : compatible avec l'ancienne version de l'application.
ALTER TABLE "depenses" ADD COLUMN "factureId" TEXT;
CREATE INDEX "depenses_factureId_idx" ON "depenses"("factureId");
ALTER TABLE "depenses" ADD CONSTRAINT "depenses_factureId_fkey" FOREIGN KEY ("factureId") REFERENCES "factures"("id") ON DELETE SET NULL ON UPDATE CASCADE;
