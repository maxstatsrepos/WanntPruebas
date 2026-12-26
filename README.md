# WANNT by Agobe

Web de deportes en vivo, diseñada para el público cubano. Next.js (App Router y TypeScript), Tailwind, Auth.js con correo y contraseña, Drizzle ORM sobre PostgreSQL y hls.js. No incluye pasarela de cobro, derechos deportivos ni señales comerciales.

## Railway + Neon: instalación

1. Crea un proyecto en Neon. En **Connect** elige la rama y base de producción. Copia la URL **pooled** (host con `-pooler`) y, si está disponible, la directa (sin `-pooler`). Deben apuntar a la misma base. Mantén TLS; el cliente usa verificación de certificado y nombre de host.
2. Sube este proyecto, incluidas `drizzle/`, `public/`, `package-lock.json` y `railway.json`, a un repositorio privado. No subas `.env` ni compartas las cadenas de conexión.
3. En Railway, **New Project → Deploy from GitHub repo**. En el servicio web, pestaña **Variables**, pon los valores indicados abajo. Si el primer despliegue arrancó antes de definirlos, vuelve a desplegar. No necesitas una segunda base en Railway ni un volumen.
4. En **Networking → Generate Domain**, abre la URL HTTPS del servicio en una pestaña normal. Si usas dominio propio, configura `AUTH_URL` con ese origen exacto y usa un solo dominio para entrar y navegar. No uses localhost en esas variables.
5. El servicio se ejecuta en Node con Railpack y escucha el `PORT` que inyecta Railway. Al arrancar aplica solo las migraciones pendientes, crea la configuración y las ofertas si corresponde y comprueba la cuenta administradora. La ruta de salud es `/api/health`. Un error de migración detiene el nuevo arranque. Para una sola réplica este flujo es automático; con varias, ejecuta las migraciones una vez antes del despliegue y usa `AUTO_MIGRATE=false`.
6. Entra en **Iniciar sesión** con el correo y la contraseña que configuraste. Debes llegar a `/admin`. Cambia la contraseña en **Mi cuenta → Seguridad**, retira `ADMIN_EMAIL`, `ADMIN_PASSWORD` y `ADMIN_RESET_ID` de Railway y vuelve a desplegar. La cuenta seguirá guardada en Neon. No retires `AUTH_SECRET`.
7. Antes de anunciar el servicio: **Administración → Configuración**, define tu WhatsApp y al menos una vía de pago. Ajusta precios y duración en **Planes**. Los precios de arranque son ejemplos. Luego carga tus propios canales y eventos autorizados.

### Variables

Ver también `.env.example`. Nunca uses el prefijo `NEXT_PUBLIC_` con claves privadas.

| Variable | Valor en el servicio de Railway |
| --- | --- |
| `DATABASE_URL` | URL pooled de Neon. Es la base de ejecución. |
| `DATABASE_URL_UNPOOLED` | Opcional; URL directa para migrar. Si falta, se usa la anterior. |
| `AUTH_SECRET` | Secreto aleatorio largo y estable, por ejemplo el resultado de `openssl rand -base64 32`. Cambiarlo invalida las sesiones. En local, si falta, se crea uno en la BD. |
| `AUTH_TRUST_HOST` | `true` detrás del proxy de Railway. La configuración de Auth.js ya habilita la confianza en el proxy. |
| `ADMIN_EMAIL` y `ADMIN_PASSWORD` | Solo alta inicial o recuperación. Usa una contraseña única de 12 caracteres como mínimo, hasta 72 bytes. No uses credenciales de la vista previa. |
| `ADMIN_RESET_ID` | Solo en recuperación. Un identificador nuevo por operación; no es la contraseña. |
| `AUTO_MIGRATE` | `true` para el arranque automático, valor predeterminado. |
| `SEED_DEMO` | `false` en producción. Solo se lee al crear la configuración por primera vez. |
| `ADMIN_WHATSAPP_NUMBER` | Opcional. Número inicial con indicativo. Después, usa el panel. |
| `AUTH_URL` | Opcional si el proxy transmite bien el origen público. Ejemplo de formato: `https://tu-dominio.example`. |
| `NEXT_PUBLIC_SITE_URL` | Opcional para SEO. A falta de este valor se usa `AUTH_URL` o `RAILWAY_PUBLIC_DOMAIN`. |

### Si el administrador no puede entrar

- En **Railway → Variables**, comprueba la base y configura `ADMIN_EMAIL` con el **mismo correo** y `ADMIN_PASSWORD` con una nueva clave fuerte. Añade un valor **nuevo** a `ADMIN_RESET_ID`, por ejemplo `recuperacion-02`, y vuelve a desplegar. Se elimina el bloqueo temporal de esa cuenta y se invalidan sus sesiones. La misma marca no vuelve a cambiar la contraseña al reiniciar.
- El inicializador se ejecuta aunque ya existan planes y usuarios. Un correo distinto crea otra cuenta administrativa, no renombra la anterior. No se convierte automáticamente una cuenta personal en admin.
- Una vez dentro, cambia la clave en Mi cuenta y retira las tres variables de administración. Nunca pongas una contraseña maestra ni un botón público para elevar permisos.
- Si después de entrar regresas al login, verifica HTTPS, el dominio, la aceptación de cookies y que `AUTH_SECRET` no cambie entre instancias. Revisa los registros del despliegue sin imprimir variables o contraseñas.

### Persistencia y copias

La aplicación no guarda información personal en el disco del contenedor. Correos, hashes bcrypt, perfiles, planes, solicitudes, pagos, comprobantes, configuración, eventos, canales, favoritos e historial se guardan en la base de `DATABASE_URL`. El navegador conserva la cookie de sesión y la preferencia de ahorro. Las URL de video las sirve el proveedor HLS.

Una base de Neon recién creada **no contiene los registros de la vista previa**. Para trasladar una instalación con cuentas reales, haz una copia verificada con las herramientas de PostgreSQL (incluido el esquema de migraciones de Drizzle), restáurala en una base vacía antes del primer arranque y comprueba cantidades, cuentas y permisos. No copies la demo a producción. Configura copias de seguridad y una política de retención para comprobantes.

## Uso

- **Antes de entrar:** portada pública con planes activos en CUP y USD, dispositivos, respuestas frecuentes, entrada y registro. Una elección de plan se conserva al entrar. No se envían URL de las señales en la vista pública.
- **Hoy:** calendario por fecha en `America/Havana`, directos, próximos y finalizados. En **Ver cartelera** se filtra por deporte y estado. Los favoritos están en Mi cuenta.
- **Canales:** señales continuas sin hora de fin. En **Administración → Canales → Crear canal**, elige deporte, pega el enlace HLS HTTPS, usa **Probar señal** y define si está publicado y si es Premium. Cada canal permite una portada propia. Una señal oculta no se reproduce ni desde su enlace directo.
- **Mi suscripción:** al solicitar un plan se crean la suscripción y el pago pendientes en una transacción. Se elige el método, se paga fuera del sitio y se envía la captura al número de WhatsApp configurado con el código de solicitud. También se puede subir el comprobante privado en la web. En **Administración → Suscripciones** comprueba el importe y aprueba o rechaza. Verificar solo el pago no activa el acceso. Las renovaciones se suman al vencimiento vigente. No se hacen cargos automáticos.
- **Mi cuenta:** datos personales, contraseña, estado, lista e historial. Para salir, usa Cerrar sesión. En móvil, el botón de menú abre el panel izquierdo.

### Cargar eventos de un día

En **Administración → Eventos → Cargar la jornada** pega filas de una hoja de cálculo, una lista de canales M3U o una línea por evento:

```text
8:00 pm | Industriales vs. Santiago | Béisbol | https://servidor.example/juego1.m3u8 | premium
21:30 | Semifinal de boxeo | Boxeo | https://servidor.example/juego2.m3u8 | gratis
```

Elige el día en hora de Cuba, la duración y **Leer la lista**. Revisa las filas, prueba las señales y publica. Un evento con enlace pasa a en vivo cuando se alcanza la hora, y a finalizado a la hora de cierre. Se actualizan al consultar la web, no se necesita cron. Puedes sustituir un enlace caído y también cargar eventos de uno en uno.

Se necesita HTTPS y CORS en la lista, segmentos, pistas y claves del proveedor. No se sube el video a Neon. Solo se carga el reproductor al tocar reproducir. Usa una lista maestra con varias calidades. Safari puede usar HLS nativo. Los dispositivos acceden por navegador, incluidos televisores compatibles; no se distribuyen aplicaciones nativas. Para evitar que un suscriptor comparta una URL válida, se necesita un proveedor con URL firmadas de corta vida.

## Desarrollo

Con Node 22 y PostgreSQL accesible:

```sh
npm ci
cp .env.example .env
# Completar las variables antes de arrancar.
npm run dev
```

`src/db/schema.ts` es el esquema. Para versionar y aplicar cambios de forma explícita:

```sh
npx drizzle-kit generate --config drizzle.neon.config.ts
npx drizzle-kit migrate --config drizzle.neon.config.ts
npx next typegen
npm exec tsc -- --noEmit
npm run build
```

`src/app` contiene las rutas, `src/actions` las mutaciones con autorización en el servidor, `src/components` la interfaz y `src/lib` las reglas de sesión, agenda y suscripción. Los datos iniciales se cargan una sola vez; las cuentas no se reconstruyen en cada despliegue.

Las fuentes Inter y Anton se sirven localmente con sus licencias en `public/fonts`. Las miniaturas deportivas incluyen fotografías de Pexels y portadas propias. Los videos opcionales de demostración son señales públicas de prueba de Mux y Apple, no programación deportiva real.
