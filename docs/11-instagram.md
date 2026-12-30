# Instagram: palabras clave y mensajes (épica #464)

Primera versión, **sin IA**. Alguien comenta o escribe una palabra clave («INFO»), recibe su mensaje por privado, dice qué busca y entra como prospecto del campus con su gestora avisada. Desde ahí contesta una persona.

Pantalla: **Publicidad › Instagram** (`/instagram`, permiso `meta_ads.edit`). Código: `backend/src/modules/instagram/`, tarea `jobs/instagramScheduler.js`, migración `403`.

## Qué cubre de la épica

| Tarea | Estado |
|---|---|
| #466 webhook, firma, cola y sin duplicados | Hecho |
| #467 conectar cuenta | Pegando el token que da Meta; sin OAuth. Para cuentas propias Meta no pide pantalla de inicio de sesión |
| #468 procesar mensajes y crear el prospecto | Hecho con palabras clave; falta Claude |
| #470 paso a una persona | Hecho: al decir qué busca, o si alguien contesta desde la app de Instagram |
| #473 comentarios, público y privado | Hecho con palabras clave; falta Claude |
| #469, #472 (cerebro con IA, contestar desde la ficha) | Sin hacer |

## Ponerlo en marcha

1. Migración `403` (como `postgres`; las tablas de la `284` tienen que estar).
2. En el `.env`: `IG_WEBHOOK_VERIFY_TOKEN` y `IG_APP_SECRET`. En producción, además, `INSTAGRAM_EN_PRODUCCION=1`.
3. En Meta, la app con el producto Instagram («API con inicio de sesión de Instagram»), la dirección `…/api/instagram/webhook` con esa misma frase, y los campos `messages` y `comments`.
4. Añadir cada cuenta de Instagram a la app, generar su token y pegarlo en la pantalla.
5. Encender la renovación de tokens (Meta Ads › Configuración › App de Meta): duran 60 días.
6. Poner las palabras, probar en el chat de la pantalla y encender la cuenta.

## Reglas de Meta que condicionan el código (documentación leída el 30/12/2026)

- **No hay aviso de «nuevo seguidor»**: no está en la [lista de avisos](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields). No se puede dar la bienvenida a quien solo sigue.
- **[Mensajes](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)**: solo después de que escriba la persona, y dentro de 24 horas. 1.000 bytes por mensaje.
- **[Respuesta privada a un comentario](https://developers.facebook.com/documentation/instagram-platform/private-replies)**: una, hasta 7 días después. Para seguir, tiene que contestar.
- **[Acceso](https://developers.facebook.com/documentation/instagram-platform/overview)**: para cuentas propias basta el estándar, sin revisión, pero Meta avisa de que «algunas funciones» pueden no ir bien. Los [avisos](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) piden acceso avanzado (revisión y verificación de la empresa) y la app publicada. Por eso los comentarios se leen además cada 5 minutos. **Sin comprobar con una cuenta real:** si los mensajes de personas ajenas a la app llegan con el acceso estándar.

## Decisiones

- Un aviso se procesa **una vez**: si algo falla a mitad no se repite, para no escribir dos veces a nadie. El error queda en `webhook_events.error` y en la conversación.
- Al encender una cuenta no se contesta a los comentarios anteriores.
- Los textos de los mensajes son datos personales: cuánto se guardan sigue por decidir (#465).
