import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes';
import dashboardRoutes from '../modules/dashboard/dashboard.routes';
import directionRoutes from '../modules/direction/direction.routes';
import dossierRoutes from '../modules/dossiers/dossiers.routes';
import clientRoutes from '../modules/clients/clients.routes';
import agencesRoutes from '../modules/agences/agences.routes';
import facturationRoutes from '../modules/facturation/facturation.routes';
import fournisseurRoutes from '../modules/fournisseurs/fournisseurs.routes';
import atRoutes from '../modules/at/at.routes';
import cautionRoutes from '../modules/cautions/cautions.routes';
import courrierRoutes from '../modules/courriers/courriers.routes';
import modelesCourrierRoutes from '../modules/modeles-courrier/modeles-courrier.routes';
import articleRoutes from '../modules/articles/articles.routes';
import processusRoutes from '../modules/processus/processus.routes';
import proformaRoutes from '../modules/proformas/proformas.routes';
import prospectRoutes from '../modules/prospects/prospects.routes';
import offresRoutes from '../modules/offres/offres.routes';
import comptabiliteRoutes from '../modules/comptabilite/comptabilite.routes';
import utilisateursRoutes from '../modules/utilisateurs/utilisateurs.routes';
import rhRoutes from '../modules/rh/rh.routes';
import parametresRoutes from '../modules/parametres/parametres.routes';
import caissesRoutes from '../modules/finance/caisses.routes';
import comptesBancairesRoutes from '../modules/finance/comptes-bancaires.routes';
import operationsRoutes from '../modules/finance/operations.routes';
import depensesRoutes from '../modules/finance/depenses.routes';
import paiementsFinanceRoutes from '../modules/finance/paiements.routes';
import rapprochementsRoutes from '../modules/finance/rapprochements.routes';
import facturesFournisseursRoutes from '../modules/finance/factures-fournisseurs.routes';
import comptesTiersRoutes from '../modules/finance/comptes-tiers.routes';
import comptesClientsRoutes from '../modules/finance/comptes-clients.routes';
import comptesFournisseursRoutes from '../modules/finance/comptes-fournisseurs.routes';
import dotationsRoutes from '../modules/finance/dotations.routes';
import justificatifsDotationRoutes from '../modules/finance/justificatifs-dotation.routes';
import documentsRoutes from '../modules/documents/documents.routes';
import saasRoutes from '../modules/saas/saas.routes';
import platformRoutes from '../modules/saas/platform.routes';
import vehiculesRoutes from '../modules/transport/vehicules.routes';
import chauffeursRoutes from '../modules/transport/chauffeurs.routes';
import coursesRoutes from '../modules/transport/courses.routes';
import maintenanceRoutes from '../modules/transport/maintenance.routes';
import devisTransportRoutes from '../modules/transport/devis.routes';
import statistiquesTransportRoutes from '../modules/transport/statistiques.routes';
import cronSauvegardeRoutes from '../modules/sauvegarde/cron.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/direction', directionRoutes);
router.use('/dossiers', dossierRoutes);
router.use('/clients', clientRoutes);
router.use('/agences', agencesRoutes);
router.use('/factures', facturationRoutes);
router.use('/fournisseurs', fournisseurRoutes);
router.use('/at', atRoutes);
router.use('/cautions', cautionRoutes);
router.use('/courriers', courrierRoutes);
router.use('/modeles-courrier', modelesCourrierRoutes);
router.use('/articles', articleRoutes);
router.use('/processus', processusRoutes);
router.use('/proformas', proformaRoutes);
router.use('/prospects', prospectRoutes);
router.use('/offres', offresRoutes);
router.use('/comptabilite', comptabiliteRoutes);
router.use('/utilisateurs', utilisateursRoutes);
router.use('/rh', rhRoutes);
router.use('/parametres', parametresRoutes);
router.use('/finance/caisses', caissesRoutes);
router.use('/finance/comptes-bancaires', comptesBancairesRoutes);
router.use('/finance/operations', operationsRoutes);
router.use('/finance/depenses', depensesRoutes);
router.use('/finance/paiements', paiementsFinanceRoutes);
router.use('/finance/rapprochements', rapprochementsRoutes);
router.use('/finance/factures-fournisseurs', facturesFournisseursRoutes);
router.use('/finance/comptes-tiers', comptesTiersRoutes);
router.use('/finance/comptes-clients', comptesClientsRoutes);
router.use('/finance/comptes-fournisseurs', comptesFournisseursRoutes);
router.use('/finance/dotations', dotationsRoutes);
router.use('/finance/justificatifs', justificatifsDotationRoutes);
router.use('/documents', documentsRoutes);
router.use('/saas', saasRoutes);
router.use('/platform', platformRoutes);
router.use('/transport/vehicules', vehiculesRoutes);
router.use('/transport/chauffeurs', chauffeursRoutes);
router.use('/transport/courses', coursesRoutes);
router.use('/transport/maintenance', maintenanceRoutes);
router.use('/transport/devis', devisTransportRoutes);
router.use('/transport/statistiques', statistiquesTransportRoutes);
router.use('/cron', cronSauvegardeRoutes);

router.get('/health', (_req, res) => {
  res.json({
    status: 'OK',
    application: 'GBTRANS ERP',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

export default router;
