## Lo nuevo

| Dónde | Qué mirar |
|---|---|
| Ventas → Nueva venta (cliente nuevo o existente) | Si el prospecto coincide en nombre+curso, correo o teléfono con otra ficha que ya tiene venta o cobro, aparece un aviso ámbar "Venta creada — revisa esta ficha parecida" con enlace "Ver ficha" y botón "Fusionar fichas" por cada coincidencia. La venta se crea igual, no se frena. |

<img width="1280" height="900" alt="crm-1430-ficha-parecida" src="https://github.com/user-attachments/assets/a44143b5-5906-4785-8530-9fc7f046cf91" />

## Qué soluciona

Antes, si alguien registraba una venta a mano sobre una ficha que en realidad era la misma persona que otra ficha ya existente (p. ej. una con correo y otra con teléfono, creadas con poca diferencia), nadie se enteraba en el momento: la venta y el cobro podían quedar repartidos en dos fichas distintas y pasar desapercibido. Esto reutiliza la misma detección de nombre+curso de #1399 y la añade al flujo de "Registrar venta", sin bloquear nada — a diferencia de "venta repetida" (#898), que sí bloquea.

## Backend
- `findFichasParecidasConVentaOCobro` en `lead.model.js`: busca otras fichas del mismo proyecto con mismo nombre de pila + producto, o mismo correo, o mismo teléfono, que ya tengan una venta (`conversions`) o un cobro de Stripe `succeeded`.
- `createSale` en `sales.service.js` adjunta `fichas_parecidas: [...]` a la respuesta de `POST /ventas` (vacío si no hay coincidencias). Si la consulta de detección falla, no tumba la creación de la venta.

## Frontend
- `RegisterSaleDialog.tsx`: si la respuesta trae `fichas_parecidas`, se muestra el aviso dentro del mismo diálogo antes de cerrarlo — en vez de llamar a `onSaved` de inmediato (que en `/ventas` cierra el diálogo externamente), se difiere hasta que el usuario cierra el aviso. Cada ficha parecida tiene "Ver ficha" y "Fusionar fichas" (abre `MergeLeadDialog` con esa ficha preseleccionada como perdedora).

## QA

| Ronda | Qué se probó | Resultado |
|---|---|---|
| 1 | Tests de backend nuevos (`avisoFichaParecidaAlCrearVenta1430.test.js`): match por nombre+curso, por correo, por teléfono, sin match, otro proyecto, error en la detección no tumba la venta | 6/6 verde |
| 2 | Regresión: suite de "venta repetida" (#898) | verde, sin cambios |
| 3 | Tests de frontend nuevos (`RegisterSaleDialog.FichaParecida.1430.test.tsx`) | 3/3 verde |
| 4 | `npx tsc --noEmit` / `npx eslint` del frontend | sin errores |
| 5 | QA manual en navegador: crear 3 fichas "Ana" con el mismo curso, la 3ª muestra el aviso con las 2 anteriores | confirmado |
| 6 | Bug real encontrado en QA manual (no lo cubrían los tests): `onSaved` se llamaba antes de revisar `fichas_parecidas`, y como `SalesPage` cierra el diálogo en `onSaved`, el aviso nunca se veía en el navegador aunque el backend sí lo mandara | corregido en este PR |
| 7 | Tras el fix: re-verificado en navegador que el aviso aparece y el diálogo no se cierra solo | confirmado |
| 8 | Tras el fix: "Cerrar" en el aviso sigue con el flujo normal (numeración de factura / cobro / cerrar), igual que si no hubiera salido el aviso | confirmado |
| 9 | Tests de frontend re-corridos tras el fix | 3/3 verde, sin romper nada |
| 10 | "Fusionar fichas" abre `MergeLeadDialog` con el `initialLoserId` correcto | confirmado |

Closes #1430

🤖 Generated with [Claude Code](https://claude.com/claude-code)
