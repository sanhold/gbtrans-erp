import { Router, Response } from 'express';
import { authenticate, authorize, requireSociete } from '../../middleware/auth';
import { AuthRequest } from '../../types';
import { ApiResponse } from '../../utils/apiResponse';
import { cacheSociete } from '../../utils/cacheMemoire';
import { DirectionService } from './direction.service';

const router = Router();
const service = new DirectionService();

router.use(authenticate, requireSociete);
// Page de pilotage : réservée à qui peut voir les montants (Directeur, administrateur).
router.use(authorize('FINANCE:VOIR_MONTANTS'));

const anneeDe = (v: unknown) => {
  const a = parseInt(String(v ?? ''), 10);
  return Number.isFinite(a) && a >= 2000 && a <= 2100 ? a : new Date().getFullYear();
};

router.get('/synthese', async (req: AuthRequest, res: Response) => {
  try {
    const annee = anneeDe(req.query.annee);
    const data = await cacheSociete('direction:synthese', req.user!.societeId, 30_000, () => service.synthese(req.user!.societeId, annee), String(annee));
    ApiResponse.success(res, data);
  } catch (e: any) { ApiResponse.error(res, e.message); }
});

router.get('/factures-normalisees', async (req: AuthRequest, res: Response) => {
  try {
    const annee = anneeDe(req.query.annee);
    const mois = parseInt(String(req.query.mois ?? ''), 10);
    const page = Math.max(parseInt(String(req.query.page ?? '1'), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '10'), 10) || 10, 1), 100);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : '';
    const r = await service.facturesNormalisees(req.user!.societeId, annee, { mois: mois >= 1 && mois <= 12 ? mois : undefined, search, page, limit });
    ApiResponse.success(res, { lignes: r.lignes, totaux: r.totaux, total: r.total, page, limit, pages: Math.max(Math.ceil(r.total / limit), 1) });
  } catch (e: any) { ApiResponse.error(res, e.message); }
});

export default router;
