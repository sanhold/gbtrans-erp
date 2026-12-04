import axios from 'axios';
import toast from 'react-hot-toast';
import { getTenantSlug } from './tenant';
import { invalidateCache, cachedGet, TTL } from './cache';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('gbtrans_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const tenant = getTenantSlug();
    if (tenant) {
      config.headers['X-Tenant-Slug'] = tenant;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    // toute mutation réussie invalide le cache client (données de référence, dashboard...)
    const method = (response.config?.method || 'get').toLowerCase();
    if (method !== 'get' && method !== 'head') invalidateCache();
    return response;
  },
  async (error) => {
    // Serveur injoignable ou en train de se reveiller (hebergement gratuit qui s'endort) :
    // une lecture (GET) est rejouee une fois apres quelques secondes, avec un message clair.
    const config = error.config;
    const statut = error.response?.status;
    const serveurIndisponible = !error.response || statut === 502 || statut === 503 || statut === 504;
    if (config && serveurIndisponible && (config.method || 'get').toLowerCase() === 'get' && !config.__dejaRejoue) {
      config.__dejaRejoue = true;
      if (typeof window !== 'undefined') {
        toast.loading('Le serveur met du temps à répondre, nouvelle tentative…', { id: 'serveur-lent' });
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        const reponse = await api.request(config);
        if (typeof window !== 'undefined') toast.dismiss('serveur-lent');
        return reponse;
      } catch (e) {
        if (typeof window !== 'undefined') toast.dismiss('serveur-lent');
        return Promise.reject(e);
      }
    }
    if (error.response?.status === 401) {
      const isLoginRequest = error.config?.url?.includes('/auth/login');
      const isProfileRequest = error.config?.url?.includes('/auth/profile');
      if (typeof window !== 'undefined' && !isLoginRequest && !isProfileRequest) {
        localStorage.removeItem('gbtrans_token');
        localStorage.removeItem('gbtrans_user');
        // Rechargement complet volontaire : repart d'un etat (stores, caches) propre.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = '/auth/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;

// Auth API
export const authApi = {
  // Délai allongé : le serveur gratuit s'endort et met jusqu'à ~1 minute à se réveiller.
  login: (email: string, motDePasse: string) =>
    api.post('/auth/login', { email, motDePasse }, { timeout: 90000 }),
  verify2FA: (email: string, code: string, token: string) =>
    api.post('/auth/verify-2fa', { email, code, token }),
  logout: () => api.post('/auth/logout'),
  profile: () => api.get('/auth/profile'),
  changePassword: (ancienMotDePasse: string, nouveauMotDePasse: string) =>
    api.post('/auth/change-password', { ancienMotDePasse, nouveauMotDePasse }),
  setup2FA: () => api.post('/auth/setup-2fa'),
  confirm2FA: (code: string) => api.post('/auth/confirm-2fa', { code }),
};

// Module Directeur (pilotage)
export const directionApi = {
  synthese: (annee: number) => api.get('/direction/synthese', { params: { annee } }),
  facturesNormalisees: (params: { annee: number; mois?: number; search?: string; page?: number; limit?: number }) =>
    api.get('/direction/factures-normalisees', { params }),
};

// Dashboard API
export const dashboardApi = {
  stats: (annee?: number) =>
    api.get('/dashboard/stats', { params: annee ? { annee } : {} }),
  caMensuel: (annee?: number) =>
    api.get('/dashboard/ca-mensuel', { params: { annee } }),
  topClients: (limit?: number, annee?: number) =>
    api.get('/dashboard/top-clients', { params: { limit, annee } }),
  alertes: () => api.get('/dashboard/alertes'),
};

// Dossiers API
export const agencesApi = {
  list: () => api.get('/agences'),
};

export const dossiersApi = {
  list: (params?: Record<string, any>) =>
    api.get('/dossiers', { params }),
  /** Liste de référence (listes déroulantes) : mise en cache 5 min, requêtes en vol dédoublonnées. */
  listRef: (limit = 500) =>
    cachedGet(`ref:dossiers:${limit}`, () => api.get('/dossiers', { params: { limit } }), TTL.reference),
  get: (id: string) => api.get(`/dossiers/${id}`),
  create: (data: any) => api.post('/dossiers', data),
  update: (id: string, data: any) => api.put(`/dossiers/${id}`, data),
  changeStatut: (id: string, statut: string, commentaire?: string) =>
    api.patch(`/dossiers/${id}/statut`, { statut, commentaire }),
  archiver: (id: string) => api.patch(`/dossiers/${id}/archiver`),
  delete: (id: string) => api.delete(`/dossiers/${id}`),
  stats: (annee?: number) =>
    api.get('/dossiers/statistiques', { params: { annee } }),
  suggestionNumeroPhysique: (nature: string, annee?: number) =>
    api.get('/dossiers/numero-physique-suggestion', { params: { nature, annee } }),
  bilan: (params?: Record<string, any>) =>
    api.get('/dossiers/bilan', { params }),
  etapes: (id: string) => api.get(`/dossiers/${id}/etapes`),
  validerEtape: (id: string, etapeDossierId: string, data: { statut: 'VALIDEE' | 'A_FAIRE'; executantId?: string; dateRealisation?: string; commentaire?: string }) =>
    api.put(`/dossiers/${id}/etapes/${etapeDossierId}`, data),
  ajouterEtape: (id: string, data: { nom: string; description?: string; obligatoire?: boolean }) =>
    api.post(`/dossiers/${id}/etapes`, data),
  reorderEtapes: (id: string, ids: string[]) =>
    api.patch(`/dossiers/${id}/etapes/reorder`, { ids }),
  supprimerEtape: (id: string, etapeDossierId: string) =>
    api.delete(`/dossiers/${id}/etapes/${etapeDossierId}`),
};

// AT (Admissions Temporaires) API
export const atApi = {
  list: (params?: Record<string, any>) => api.get('/at', { params }),
  get: (id: string) => api.get(`/at/${id}`),
  create: (data: any) => api.post('/at', data),
  update: (id: string, data: any) => api.put(`/at/${id}`, data),
  apurer: (id: string, data?: any) => api.patch(`/at/${id}/apurer`, data),
  prolonger: (id: string, data: any) => api.patch(`/at/${id}/prolonger`, data),
  prolongations: (id: string) => api.get(`/at/${id}/prolongations`),
  annuler: (id: string) => api.patch(`/at/${id}/annuler`),
};

// Cautions (dépôts conteneurs compagnies maritimes) API
export const cautionsApi = {
  list: (params?: Record<string, any>) => api.get('/cautions', { params }),
  stats: () => api.get('/cautions/stats'),
  create: (data: any) => api.post('/cautions', data),
  update: (id: string, data: any) => api.put(`/cautions/${id}`, data),
  activer: (id: string) => api.patch(`/cautions/${id}/activer`),
  desactiver: (id: string) => api.patch(`/cautions/${id}/desactiver`),
  marquerCourrier: (id: string, dateDepotCourrier?: string) => api.patch(`/cautions/${id}/courrier`, { dateDepotCourrier }),
  annulerCourrier: (id: string) => api.patch(`/cautions/${id}/annuler-courrier`),
  payer: (id: string, datePaiement?: string) => api.patch(`/cautions/${id}/payer`, { datePaiement }),
  delete: (id: string) => api.delete(`/cautions/${id}`),
};

// Transport : flotte, chauffeurs, courses, maintenance
export const vehiculesApi = {
  list: (params?: Record<string, any>) => api.get('/transport/vehicules', { params }),
  get: (id: string) => api.get(`/transport/vehicules/${id}`),
  create: (data: any) => api.post('/transport/vehicules', data),
  update: (id: string, data: any) => api.put(`/transport/vehicules/${id}`, data),
  delete: (id: string) => api.delete(`/transport/vehicules/${id}`),
};

export const chauffeursApi = {
  list: (params?: Record<string, any>) => api.get('/transport/chauffeurs', { params }),
  get: (id: string) => api.get(`/transport/chauffeurs/${id}`),
  create: (data: any) => api.post('/transport/chauffeurs', data),
  update: (id: string, data: any) => api.put(`/transport/chauffeurs/${id}`, data),
  delete: (id: string) => api.delete(`/transport/chauffeurs/${id}`),
};

export const coursesApi = {
  list: (params?: Record<string, any>) => api.get('/transport/courses', { params }),
  get: (id: string) => api.get(`/transport/courses/${id}`),
  create: (data: any) => api.post('/transport/courses', data),
  update: (id: string, data: any) => api.put(`/transport/courses/${id}`, data),
  changerStatut: (id: string, statut: string, commentaire?: string) => api.patch(`/transport/courses/${id}/statut`, { statut, commentaire }),
  delete: (id: string) => api.delete(`/transport/courses/${id}`),
  facturer: (courseIds: string[]) => api.post('/transport/courses/facturer', { courseIds }),
};

export const maintenanceApi = {
  list: (params?: Record<string, any>) => api.get('/transport/maintenance', { params }),
  alertes: () => api.get('/transport/maintenance/alertes'),
  create: (data: any) => api.post('/transport/maintenance', data),
  update: (id: string, data: any) => api.put(`/transport/maintenance/${id}`, data),
  delete: (id: string) => api.delete(`/transport/maintenance/${id}`),
};

export const devisTransportApi = {
  list: (params?: Record<string, any>) => api.get('/transport/devis', { params }),
  get: (id: string) => api.get(`/transport/devis/${id}`),
  create: (data: any) => api.post('/transport/devis', data),
  update: (id: string, data: any) => api.put(`/transport/devis/${id}`, data),
  envoyer: (id: string) => api.post(`/transport/devis/${id}/envoyer`),
  valider: (id: string, data?: { vehiculeId?: string; chauffeurId?: string }) => api.post(`/transport/devis/${id}/valider`, data || {}),
  refuser: (id: string) => api.post(`/transport/devis/${id}/refuser`),
  delete: (id: string) => api.delete(`/transport/devis/${id}`),
};

export const statistiquesTransportApi = {
  get: (params?: Record<string, any>) => api.get('/transport/statistiques', { params }),
};

// Courriers (entrants / sortants) API
export const courriersApi = {
  list: (params?: Record<string, any>) => api.get('/courriers', { params }),
  get: (id: string) => api.get(`/courriers/${id}`),
  create: (data: any) => api.post('/courriers', data),
  update: (id: string, data: any) => api.put(`/courriers/${id}`, data),
  changerStatut: (id: string, statut: string) => api.patch(`/courriers/${id}/statut`, { statut }),
  delete: (id: string) => api.delete(`/courriers/${id}`),
};

// Modèles de courrier (paramétrage) API
export const modelesCourrierApi = {
  list: (params?: Record<string, any>) => api.get('/modeles-courrier', { params }),
  get: (id: string) => api.get(`/modeles-courrier/${id}`),
  create: (data: any) => api.post('/modeles-courrier', data),
  update: (id: string, data: any) => api.put(`/modeles-courrier/${id}`, data),
  delete: (id: string) => api.delete(`/modeles-courrier/${id}`),
};

// Documents / Archives Numériques API
export const documentsApi = {
  list: (params?: Record<string, any>) => api.get('/documents', { params }),
  comptageCategories: () => api.get('/documents/comptage-categories'),
  upload: (formData: FormData) => api.post('/documents', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  // Fichier servi via une route authentifiée (filtrée par société), plus via /uploads en statique.
  fichier: (id: string) => api.get(`/documents/${id}/fichier`, { responseType: 'blob' }),
};

// Clients API
export const clientsApi = {
  list: (params?: Record<string, any>) =>
    api.get('/clients', { params }),
  /** Liste de référence (listes déroulantes) : mise en cache 5 min, requêtes en vol dédoublonnées. */
  listRef: (limit = 500) =>
    cachedGet(`ref:clients:${limit}`, () => api.get('/clients', { params: { limit } }), TTL.reference),
  get: (id: string) => api.get(`/clients/${id}`),
  create: (data: any) => api.post('/clients', data),
  update: (id: string, data: any) => api.put(`/clients/${id}`, data),
  bloquer: (id: string, motif: string) =>
    api.patch(`/clients/${id}/bloquer`, { motif }),
  debloquer: (id: string) => api.patch(`/clients/${id}/debloquer`),
};

// Factures API
export const facturesApi = {
  list: (params?: Record<string, any>) =>
    api.get('/factures', { params }),
  get: (id: string) => api.get(`/factures/${id}`),
  create: (data: any) => api.post('/factures', data),
  depensesDisponibles: (dossierId: string, factureId?: string) =>
    api.get('/factures/depenses-disponibles', { params: { dossierId, factureId } }),
  definirDepenses: (id: string, depenseIds: string[]) =>
    api.put(`/factures/${id}/depenses`, { depenseIds }),
  valider: (id: string) => api.patch(`/factures/${id}/valider`),
  annuler: (id: string) => api.patch(`/factures/${id}/annuler`),
  creerAvoir: (id: string, motif: string) =>
    api.post(`/factures/${id}/avoir`, { motif }),
  updateNumeroNormalise: (id: string, numeroNormalise: string) =>
    api.patch(`/factures/${id}/numero-normalise`, { numeroNormalise }),
  payer: (id: string, data: any) =>
    api.post(`/factures/${id}/paiement`, data),
  stats: (annee?: number) =>
    api.get('/factures/statistiques', { params: { annee } }),
};

// Finance API
export const financeApi = {
  caisses: {
    list: () => api.get('/finance/caisses'),
    create: (data: any) => api.post('/finance/caisses', data),
    update: (id: string, data: any) => api.put(`/finance/caisses/${id}`, data),
    desactiver: (id: string) => api.patch(`/finance/caisses/${id}/desactiver`),
    activer: (id: string) => api.patch(`/finance/caisses/${id}/activer`),
  },
  comptesBancaires: {
    list: () => api.get('/finance/comptes-bancaires'),
    create: (data: any) => api.post('/finance/comptes-bancaires', data),
    update: (id: string, data: any) => api.put(`/finance/comptes-bancaires/${id}`, data),
    desactiver: (id: string) => api.patch(`/finance/comptes-bancaires/${id}/desactiver`),
    activer: (id: string) => api.patch(`/finance/comptes-bancaires/${id}/activer`),
  },
  operations: {
    list: (params?: Record<string, any>) => api.get('/finance/operations', { params }),
    create: (data: any) => api.post('/finance/operations', data),
    agents: () => api.get('/finance/operations/agents'),
  },
  depenses: {
    list: (params?: Record<string, any>) => api.get('/finance/depenses', { params }),
    create: (data: any) => api.post('/finance/depenses', data),
    update: (id: string, data: any) => api.put(`/finance/depenses/${id}`, data),
  },
  paiements: {
    list: (params?: Record<string, any>) => api.get('/finance/paiements', { params }),
  },
  rapprochements: {
    list: (params?: Record<string, any>) => api.get('/finance/rapprochements', { params }),
    create: (data: any) => api.post('/finance/rapprochements', data),
    updateStatut: (id: string, statut: string) => api.patch(`/finance/rapprochements/${id}/statut`, { statut }),
  },
  comptesTiers: {
    list: (params?: Record<string, any>) => api.get('/finance/comptes-tiers', { params }),
    create: (data: any) => api.post('/finance/comptes-tiers', data),
    update: (id: string, data: any) => api.put(`/finance/comptes-tiers/${id}`, data),
    desactiver: (id: string) => api.patch(`/finance/comptes-tiers/${id}/desactiver`),
    activer: (id: string) => api.patch(`/finance/comptes-tiers/${id}/activer`),
  },
  comptesClients: {
    list: () => api.get('/finance/comptes-clients'),
    get: (clientId: string) => api.get(`/finance/comptes-clients/${clientId}`),
  },
  comptesFournisseurs: {
    list: () => api.get('/finance/comptes-fournisseurs'),
    get: (fournisseurId: string) => api.get(`/finance/comptes-fournisseurs/${fournisseurId}`),
  },
  facturesFournisseurs: {
    list: (params?: Record<string, any>) => api.get('/finance/factures-fournisseurs', { params }),
    get: (id: string) => api.get(`/finance/factures-fournisseurs/${id}`),
    create: (data: any) => api.post('/finance/factures-fournisseurs', data),
    valider: (id: string) => api.patch(`/finance/factures-fournisseurs/${id}/valider`),
    payer: (id: string, data: any) => api.post(`/finance/factures-fournisseurs/${id}/paiement`, data),
    ajouterLigne: (id: string, data: any) => api.post(`/finance/factures-fournisseurs/${id}/lignes`, data),
    modifierLigne: (id: string, ligneId: string, data: any) => api.put(`/finance/factures-fournisseurs/${id}/lignes/${ligneId}`, data),
    supprimerLigne: (id: string, ligneId: string) => api.delete(`/finance/factures-fournisseurs/${id}/lignes/${ligneId}`),
  },
  dotations: {
    list: (params?: Record<string, any>) => api.get('/finance/dotations', { params }),
    get: (id: string) => api.get(`/finance/dotations/${id}`),
    create: (data: any) => api.post('/finance/dotations', data),
    update: (id: string, data: any) => api.put(`/finance/dotations/${id}`, data),
    annuler: (id: string) => api.patch(`/finance/dotations/${id}/annuler`),
    reversement: (id: string, beneficiaire: string) => api.patch(`/finance/dotations/${id}/reversement`, { beneficiaire }),
  },
  justificatifs: {
    mesDotations: () => api.get('/finance/justificatifs/mes-dotations'),
    create: (data: any) => api.post('/finance/justificatifs', data),
    soumettre: (dotationId: string) => api.post('/finance/justificatifs/soumettre', { dotationId }),
    file: (vue?: string) => api.get('/finance/justificatifs/file', { params: { vue } }),
    dotation: (dotationId: string) => api.get(`/finance/justificatifs/dotation/${dotationId}`),
    createComptable: (data: any) => api.post('/finance/justificatifs/comptable', data),
    validerDotation: (data: any) => api.post('/finance/justificatifs/valider-dotation', data),
    delete: (id: string) => api.delete(`/finance/justificatifs/${id}`),
    list: (params?: Record<string, any>) => api.get('/finance/justificatifs', { params }),
    piece: (id: string) => api.get(`/finance/justificatifs/${id}/piece`),
    valider: (id: string, data: any) => api.post(`/finance/justificatifs/${id}/valider`, data),
    rejeter: (id: string, motif: string) => api.post(`/finance/justificatifs/${id}/rejeter`, { motif }),
  },
};

// Catalogue des Prestations API
export const catalogueApi = {
  list: () => api.get('/proformas/catalogue'),
  create: (data: any) => api.post('/proformas/catalogue', data),
  update: (id: string, data: any) => api.put(`/proformas/catalogue/${id}`, data),
  delete: (id: string) => api.delete(`/proformas/catalogue/${id}`),
};

// Offres Commerciales API
export const offresApi = {
  list: (params?: Record<string, any>) => api.get('/offres', { params }),
  get: (id: string) => api.get(`/offres/${id}`),
  create: (data: any) => api.post('/offres', data),
  update: (id: string, data: any) => api.put(`/offres/${id}`, data),
  changerStatut: (id: string, statut: string) => api.patch(`/offres/${id}/statut`, { statut }),
  transformerProforma: (id: string) => api.post(`/offres/${id}/transformer-proforma`),
  delete: (id: string) => api.delete(`/offres/${id}`),
};

// Comptabilité API
export const comptabiliteApi = {
  exercices: (params?: Record<string, any>) => api.get('/comptabilite/exercices', { params }),
  creerExercice: (data: any) => api.post('/comptabilite/exercices', data),
  cloturerExercice: (id: string) => api.patch(`/comptabilite/exercices/${id}/cloturer`),
  rouvrirExercice: (id: string) => api.patch(`/comptabilite/exercices/${id}/rouvrir`),
  journaux: () => api.get('/comptabilite/journaux'),
  creerJournal: (data: any) => api.post('/comptabilite/journaux', data),
  modifierJournal: (id: string, data: any) => api.put(`/comptabilite/journaux/${id}`, data),
  supprimerJournal: (id: string) => api.delete(`/comptabilite/journaux/${id}`),
  ecritures: (params?: Record<string, any>) => api.get('/comptabilite/ecritures', { params }),
  creerEcriture: (data: any) => api.post('/comptabilite/ecritures', data),
  modifierEcriture: (id: string, data: any) => api.put(`/comptabilite/ecritures/${id}`, data),
  validerEcriture: (id: string) => api.patch(`/comptabilite/ecritures/${id}/valider`),
  supprimerEcriture: (id: string) => api.delete(`/comptabilite/ecritures/${id}`),
  comptes: (params?: Record<string, any>) => api.get('/comptabilite/comptes', { params }),
  creerCompte: (data: any) => api.post('/comptabilite/comptes', data),
  modifierCompte: (id: string, data: any) => api.put(`/comptabilite/comptes/${id}`, data),
  supprimerCompte: (id: string) => api.delete(`/comptabilite/comptes/${id}`),
  verrouillerCompte: (id: string) => api.patch(`/comptabilite/comptes/${id}/verrouiller`),
  deverrouillerCompte: (id: string) => api.patch(`/comptabilite/comptes/${id}/deverrouiller`),
  syscohadaReference: () => api.get('/comptabilite/comptes/syscohada-reference'),
  importerSyscohada: (numeros?: string[]) => api.post('/comptabilite/comptes/importer-syscohada', { numeros }),
  decisions: (params?: Record<string, any>) => api.get('/comptabilite/decisions', { params }),
  decider: (data: { items: { source: string; id: string }[]; decision: string; numeroFne?: string; motif?: string }) => api.post('/comptabilite/decisions/decider', data),
  restaurerDecisions: (data: { items: { kind: string; id: string }[] }) => api.post('/comptabilite/decisions/restaurer', data),
  corrigerFne: (id: string, numeroFne: string) => api.patch(`/comptabilite/decisions/${id}/fne`, { numeroFne }),
  ecrituresAttente: (params?: Record<string, any>) => api.get('/comptabilite/ecritures-attente', { params }),
  propositionEnAttente: (id: string) => api.get(`/comptabilite/ecritures-attente/${id}/proposition`),
  ajouterEnAttente: (data: any) => api.post('/comptabilite/ecritures-attente', data),
  comptabiliserEnAttente: (id: string, data: any) => api.post(`/comptabilite/ecritures-attente/${id}/comptabiliser`, data),
  rejeterEnAttente: (id: string, motif?: string) => api.post(`/comptabilite/ecritures-attente/${id}/rejeter`, { motif }),
  genererComptaAuto: (data: { dateDebut?: string; dateFin?: string; sources?: string[]; exerciceId?: string }) => api.post('/comptabilite/compta-auto/generer', data),
  grandLivre: (params?: Record<string, any>) => api.get('/comptabilite/grand-livre', { params }),
  balance: (params?: Record<string, any>) => api.get('/comptabilite/balance', { params }),
  bilan: (params?: Record<string, any>) => api.get('/comptabilite/bilan', { params }),
};

// Utilisateurs / Profils / Permissions API
export const utilisateursApi = {
  maSignature: () => api.get('/utilisateurs/moi/signature'),
  setMaSignature: (data: { signature?: string | null; cachet?: string | null }) => api.put('/utilisateurs/moi/signature', data),
  list: () => api.get('/utilisateurs'),
  create: (data: any) => api.post('/utilisateurs', data),
  update: (id: string, data: any) => api.put(`/utilisateurs/${id}`, data),
  toggleStatut: (id: string) => api.patch(`/utilisateurs/${id}/statut`),
  deverrouiller: (id: string) => api.patch(`/utilisateurs/${id}/deverrouiller`),
  resetPassword: (id: string, motDePasse: string) => api.put(`/utilisateurs/${id}/reset-password`, { motDePasse }),
  profils: {
    list: () => api.get('/utilisateurs/profils/liste'),
    create: (data: any) => api.post('/utilisateurs/profils', data),
    update: (id: string, data: any) => api.put(`/utilisateurs/profils/${id}`, data),
    delete: (id: string) => api.delete(`/utilisateurs/profils/${id}`),
    setPermissions: (id: string, permissionIds: string[]) => api.put(`/utilisateurs/profils/${id}/permissions`, { permissionIds }),
  },
  permissions: {
    list: () => api.get('/utilisateurs/permissions/liste'),
  },
};

// Paramètres API
export const parametresApi = {
  societe: {
    get: () => api.get('/parametres/societe'),
    identite: () => api.get('/parametres/societe/identite'),
    update: (data: any) => api.put('/parametres/societe', data),
    setLogo: (logo: string | null) => api.put('/parametres/societe/logo', { logo }),
    setSignature: (signature: string | null) => api.put('/parametres/societe/signature', { signature }),
  },
  numerotations: {
    list: () => api.get('/parametres/numerotations'),
    update: (module: string, data: { prefixe: string; longueur: number }) => api.put(`/parametres/numerotations/${module}`, data),
  },
  sauvegarde: {
    get: () => api.get('/parametres/sauvegarde'),
    update: (data: { backupActif?: boolean; backupFrequenceJours?: number; backupEmailDestination?: string }) => api.put('/parametres/sauvegarde', data),
    executer: () => api.post('/parametres/sauvegarde/executer'),
  },
};

// RH & Paie API
export const rhApi = {
  employes: {
    list: (params?: Record<string, any>) => api.get('/rh/employes', { params }),
    get: (id: string) => api.get(`/rh/employes/${id}`),
    create: (data: any) => api.post('/rh/employes', data),
    update: (id: string, data: any) => api.put(`/rh/employes/${id}`, data),
    toggleStatut: (id: string) => api.patch(`/rh/employes/${id}/statut`),
  },
  bulletins: {
    list: (params?: Record<string, any>) => api.get('/rh/bulletins', { params }),
    get: (id: string) => api.get(`/rh/bulletins/${id}`),
    generer: (periodeMois: number, periodeAnnee: number, employeIds?: string[]) =>
      api.post('/rh/bulletins/generer', { periodeMois, periodeAnnee, employeIds }),
    update: (id: string, data: any) => api.put(`/rh/bulletins/${id}`, data),
    valider: (id: string) => api.patch(`/rh/bulletins/${id}/valider`),
    payer: (id: string, modePaiement?: string, datePaiement?: string) =>
      api.patch(`/rh/bulletins/${id}/payer`, { modePaiement, datePaiement }),
    delete: (id: string) => api.delete(`/rh/bulletins/${id}`),
  },
};

// SaaS : formules, inscription, abonnement (hors authentification applicative)
export const saasApi = {
  plans: () => api.get('/saas/plans'),
  contenuVitrine: () => api.get('/saas/contenu-vitrine'),
  sousDomaineDisponible: (valeur: string) => api.get('/saas/sous-domaine-disponible', { params: { valeur } }),
  inscription: (data: { raisonSociale: string; email: string; motDePasse: string; nom: string; prenom: string; telephone?: string; sousDomaine: string; planCode: string; periodicite?: 'MENSUEL' | 'ANNUEL'; activiteTransit?: boolean; activiteTransport?: boolean }) =>
    api.post('/saas/inscription', data),
  abonnement: () => api.get('/saas/abonnement'),
  correspondants: () => api.get('/saas/correspondants'),
  payerAbonnement: (correspondant: string, telephone: string) => api.post('/saas/abonnement/paiement', { correspondant, telephone }),
  statutPaiement: (depositId: string) => api.get(`/saas/paiements/${depositId}/statut`),
};


/**
 * Réveille le serveur en arrière-plan (hébergement gratuit qui s'endort) : à appeler à l'ouverture
 * d'une page de connexion pour que le serveur soit prêt quand l'utilisateur valide le formulaire.
 * Sans effet visible : aucune erreur, aucun message.
 */
export function reveillerServeur() {
  if (typeof window === 'undefined') return;
  try {
    fetch(`${API_BASE_URL}/health`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
  } catch {
    // ignoré
  }
}
