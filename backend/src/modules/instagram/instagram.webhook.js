import express, { Router } from 'express';
import * as ctrl from './instagram.controller.js';

/**
 * El webhook de Instagram (#466): `/api/instagram/webhook`. Sin sesión: la puerta
 * es la firma de Meta (X-Hub-Signature-256), que se calcula sobre el cuerpo EN
 * BRUTO. Por eso se monta en app.js antes del `express.json` general.
 */
const router = Router();
router.get('/', ctrl.verificar);
router.post('/', express.raw({ type: '*/*', limit: '1mb' }), ctrl.recibir);
export default router;
