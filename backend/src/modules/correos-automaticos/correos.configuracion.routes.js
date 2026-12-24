import { Router } from 'express';
import { verifyToken } from '../../shared/middleware/auth.js';
import { puede } from '../../shared/middleware/permissions.js';
import * as ctrl from './correos.configuracion.controller.js';

const router = Router();
router.use(verifyToken);

// Informe mensual y facturas de colaboradores, desde la pantalla (#1203): de
// serie, solo admin. La copia diaria NO está aquí (bloqueada por Diego).
router.get('/', puede('correos_automaticos.view'), ctrl.listar);
router.get('/:correoId', puede('correos_automaticos.view'), ctrl.uno);
router.put('/:correoId', puede('correos_automaticos.configurar'), ctrl.guardar);
router.post('/:correoId/probar', puede('correos_automaticos.configurar'), ctrl.probar);

export default router;

