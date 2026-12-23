import { alcanceComercial, enElAlcance } from '../../shared/utils/roles.js';
import { tienePermiso } from '../../shared/middleware/permissions.js';
import { textoFaltaPermiso } from '../../shared/utils/faltaPermiso.js';

/*
  ¿PUEDE GESTIONAR LA VENTA DE ESTE PROSPECTO quien pide la ficha? (dar de
  baja, registrar un pago, fraccionar...). Gemela de CRM-ISEIE#1225.

  El mismo fallo que CRM#1220 (ver puede-eliminar.js), esta vez en «editar
  venta»: ClientDetailPage y LeadDetailPage lo decidían por su cuenta (admin o
  superadmin por ROL y, si no, solo si la responsable era ella), sin conocer el
  equipo. Una líder de equipo no podía gestionar las ventas de las gestoras de
  su equipo, aunque `alcanceComercial` ya las incluye y `conversion.acceso.js`
  usa esa misma regla al guardar la venta.

  Se decide aquí, una vez, y va en la ficha como `puede_gestionar_venta` /
  `motivo_no_gestionar_venta`; la pantalla solo lo pinta.
  Mismo fichero en CRM-ISEIE (paridad).
*/
export const MOTIVO_SIN_PERMISO = textoFaltaPermiso('conversions.edit', { para: 'editar ventas' });
export const MOTIVO_DE_OTRA = 'Es una venta de otra gestora: la gestiona ella o un admin de su campus. Si hay que cambiar algo, pídeselo.';

export async function marcarPuedeGestionarVenta(req, lead) {
  if (!lead) return lead;
  if (!(await tienePermiso(req, 'conversions.edit'))) {
    lead.puede_gestionar_venta = false;
    lead.motivo_no_gestionar_venta = MOTIVO_SIN_PERMISO;
    return lead;
  }
  const alcance = await alcanceComercial(req.user);
  const puede = enElAlcance(alcance, lead.responsable_id);
  lead.puede_gestionar_venta = puede;
  if (!puede) lead.motivo_no_gestionar_venta = MOTIVO_DE_OTRA;
  return lead;
}
