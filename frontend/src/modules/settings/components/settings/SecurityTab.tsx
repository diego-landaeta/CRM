import { ShieldCheck } from '@phosphor-icons/react';
import { Badge } from '@/shared/components/ui/badge';
import { CabeceraAjuste, FilaAjuste } from './FilaAjuste';

const ITEMS = [
  { label: 'Encriptacion de credenciales API', value: 'AES-256-GCM' },
  { label: 'Hash de contraseñas', value: 'bcrypt (cost factor 12)' },
  { label: 'JWT Access Token TTL', value: '15 minutos' },
  { label: 'Refresh Token TTL', value: '30 dias (httpOnly cookie)' },
  { label: 'CORS', value: 'Por dominio de proyecto' },
  { label: 'PostgreSQL', value: 'Solo acceso local (no expuesto)' },
  { label: 'Certificado SSL', value: "Let's Encrypt (auto-renewal)" },
  { label: 'Pre-signed URLs', value: '15 min expiracion' },
];

export default function SecurityTab() {
  return (
    <div>
      <CabeceraAjuste titulo="Seguridad" descripcion="Configuración de seguridad del sistema" />
      <div className="space-y-3.5">
        {ITEMS.map((s) => (
          <FilaAjuste key={s.label} icono={ShieldCheck} titulo={s.label} detalle={s.value}>
            <Badge variant="exito">OK</Badge>
          </FilaAjuste>
        ))}
      </div>
    </div>
  );
}
