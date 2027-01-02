# Instagram: palabras clave y mensajes (épica #464)

Primera versión, **sin IA**. Alguien comenta o escribe una palabra clave («INFO»), recibe su mensaje por privado, dice qué busca y entra como prospecto del campus con su gestora avisada. Desde ahí contesta una persona.

Pantalla: **Anuncios › Instagram** (`/instagram`, permiso `meta_ads.edit`). Código: `backend/src/modules/instagram/`, tarea `jobs/instagramScheduler.js`, migración `403`.

## Qué cubre de la épica

| Tarea | Estado |
|---|---|
| #466 webhook, firma, cola y sin duplicados | Hecho |
| #467 conectar cuenta | Pegando el token que da Meta; sin OAuth. Para cuentas propias Meta no pide pantalla de inicio de sesión |
| #468 procesar mensajes y crear el prospecto | Hecho con palabras clave, juntando los mensajes seguidos (`debounce_seconds`, 10 de serie); falta Claude |
| #470 paso a una persona | Hecho: al decir qué busca, o si alguien contesta desde la app de Instagram. El bot se calla `human_pause_hours` (24 de serie) |
| #473 comentarios, público y privado | Hecho con palabras clave; falta Claude |
| #469, #472 (cerebro con IA, contestar desde la ficha) | Sin hacer |

## Ponerlo en marcha

1. Migración `403` (como `postgres`; las tablas de la `284` tienen que estar).
2. En Anuncios › Conexión con Meta, el ID y la clave secreta de la app (en Meta: Configuración de la aplicación › Información básica). Se guardan cifrados. De reserva valen `IG_APP_SECRET` e `IG_WEBHOOK_VERIFY_TOKEN` del `.env`. En producción, además, `INSTAGRAM_EN_PRODUCCION=1`: enciende el servidor (la tarea y las respuestas). La entrada del menú no depende de él: sale también en producción a quien tiene `meta_ads.edit`, aunque el servidor esté apagado. Ese cambio de menú está pendiente de Diego (`menu-instagram-464` en `cambios-aprobados.js`).
3. En Meta, la app con el caso de uso «API de Instagram» › «API setup with Unified login» y una configuración con `instagram_basic`, `instagram_manage_messages` e `instagram_manage_comments`. La dirección de los avisos, su frase y los campos `messages` y `comments` los pone el botón «Activar» de Conexión con Meta. Meta guarda una sola dirección por app: si va a otro sitio, lo dice y pide confirmarlo.
4. Añadir cada cuenta de Instagram a la app, generar su token **eligiendo solo esa cuenta** y pegarlo en la pantalla. Un token que da paso a varias no se acepta.
5. Encender la revisión diaria de tokens (Anuncios › Conexión con Meta). El de Instagram no caduca, pero deja de valer si se quita la app de la empresa o se mueve la cuenta: se comprueba cada día y se avisa.
6. Poner las palabras, probar en el chat de la pantalla y encender la cuenta.

## Reglas de Meta que condicionan el código (documentación leída el 30/12/2026 y el 01/01/2027)

- **[Inicio de sesión unificado](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login)**: las apps nuevas ya no pueden usar la «API con inicio de sesión de Instagram» (`graph.instagram.com`, tokens de 60 días). Con la unificada se llama a `graph.facebook.com`, `/me` no es la cuenta (se pide `/me/assigned_instagram_accounts`) y los permisos son `instagram_*`. Los comentarios pueden llegar con `comment_id` en vez de `id`.

- **No hay aviso de «nuevo seguidor»**: no está en la [lista de avisos](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields). No se puede dar la bienvenida a quien solo sigue.
- **[Mensajes](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)**: solo después de que escriba la persona, y dentro de 24 horas. 1.000 bytes por mensaje.
- **[Respuesta privada a un comentario](https://developers.facebook.com/documentation/instagram-platform/private-replies)**: una, hasta 7 días después. Para seguir, tiene que contestar.
- **[Acceso](https://developers.facebook.com/documentation/instagram-platform/overview)**: para cuentas propias basta el estándar, sin revisión, pero Meta avisa de que «algunas funciones» pueden no ir bien. Los [avisos](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) piden acceso avanzado (revisión y verificación de la empresa) y la app publicada. Por eso los comentarios se leen además cada 5 minutos. **Sin comprobar con una cuenta real:** si los mensajes de personas ajenas a la app llegan con el acceso estándar.

## Decisiones

- **Sin palabra clave no se contesta.** Por privado también escriben alumnos. La bienvenida es una opción de cada cuenta y nace apagada.
- **Los mensajes seguidos se contestan juntos**, cuando la persona lleva `debounce_seconds` sin escribir. El turno queda en `ig_conversations.reply_due_at`, así que un reinicio no lo pierde. «Busca» lleva todo lo que escribió en el último día.
- **Si contesta el equipo, es una pausa**, no el final. Si la persona ya había recibido la pregunta, lo siguiente que diga crea su prospecto igual, sin que el bot le escriba.
- **Quien vuelve:** pasada la pausa, un comentario con la palabra o un mensaje que sea solo la palabra lo empieza de nuevo. No se crea otra ficha; se avisa a su gestora (`instagram_vuelve`). Durante la pausa, un comentario va a su historial, con aviso y sin respuesta del bot. Si pasada la pausa escribe otra cosa, tampoco se le contesta: se avisa a su gestora, una vez al día.
- **La pregunta caduca a los 7 días.** Si no la contestó y escribe meses después, su mensaje no se toma por «lo que busca».
- Los avisos van a la gestora de la ficha si sigue activa y en el campus; si no, a quien puede llevar la cuenta. Al fusionar fichas, la conversación pasa a la que se queda.
- **Un mensaje no se envía dos veces.** Un aviso se procesa una vez y se da por atendido antes de escribir. Si Instagram rechaza el envío, queda en la conversación y no se repite.
- **El alta del prospecto sí se reintenta**, al minuto y a los 5 minutos: no se duplica. Si falla las tres veces, se avisa a quien puede llevar la cuenta (`instagram_sin_prospecto`) y se ve en la pantalla.
- Los comentarios se leen de las 100 últimas publicaciones, hasta 1.000 por publicación, y solo de las que tienen comentarios nuevos.
- Al quitar o apagar la última palabra, la cuenta se apaga y la pantalla lo dice.
- Al encender una cuenta no se contesta a los comentarios anteriores.
- Los textos de los mensajes son datos personales: cuánto se guardan sigue por decidir (#465).
