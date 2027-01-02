import { Router } from 'express';
import { verifyToken } from '../../shared/middleware/auth.js';
import { puede } from '../../shared/middleware/permissions.js';
import * as ctrl from './instagram.controller.js';

const router = Router();
router.use(verifyToken);

// El permiso de conectar las cuentas de Meta: aquí se ven conversaciones y se
// decide qué se escribe a la gente. Y solo de SUS campus (lo mira el controlador).
const configurar = puede('meta_ads.edit');

// La app es de todo el CRM: cambiar a dónde manda sus avisos pide además `meta_ads.app`.
router.get('/avisos', configurar, ctrl.avisos);
router.post('/avisos', configurar, puede('meta_ads.app'), ctrl.ponerAvisos);

router.get('/accounts', configurar, ctrl.listar);
router.post('/accounts', configurar, ctrl.conectar);
router.patch('/accounts/:id/active', configurar, ctrl.activar);
router.put('/accounts/:id/texts', configurar, ctrl.guardarTextos);
router.put('/accounts/:id/rules', configurar, ctrl.guardarRegla);
router.delete('/accounts/:id/rules/:reglaId', configurar, ctrl.borrarRegla);
router.post('/accounts/:id/try', configurar, ctrl.probar);
router.get('/accounts/:id/conversations', configurar, ctrl.conversaciones);

export default router;
