import router from './instagram.routes.js';

// El webhook va aparte (instagram.webhook.js): en bruto y sin sesión.
export default { prefix: '/api/instagram', router };
