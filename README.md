# Alfapymes — sitio + panel de administración

Sitio web de Alfapymes (corredores de seguros) con panel de administración
propio: el cliente entra con usuario y contraseña y los cambios que guarda
quedan publicados de inmediato, sin descargar ni subir archivos a mano.

## Arquitectura

- **Backend:** Node.js + Express (`server/index.js`)
- **Base de datos:** PostgreSQL vía Prisma (recomendado: [Neon](https://neon.tech), plan gratuito)
- **Autenticación del panel:** JWT (login con email + contraseña, bcrypt para el hash)
- **Frontend público:** el mismo `index.html` de siempre (HTML/CSS/JS plano), ahora
  lee el contenido desde `/api/content` en vez del `content.json` estático
  (ese archivo se mantiene como respaldo automático).
- **Panel admin:** `/admin` — pantalla de login y luego el mismo formulario de
  siempre, pero el botón "Guardar y publicar" escribe directo en la base de
  datos a través de la API.
- **Solicitudes recibidas (mini-CRM):** los formularios públicos del sitio
  (cotizar, contacto, inspección) guardan cada envío en la base de datos
  (`POST /api/mensajes`, sin login) y aparecen en el panel bajo "Solicitudes
  recibidas", con un estado editable (Nuevo / En gestión / Cerrado). Si por
  algún motivo no se pudiera guardar (sin conexión, servidor caído), el sitio
  cae de respaldo a abrir un correo (`mailto:`) para no perder la solicitud.

## Desarrollo local

```bash
npm install
cp .env.example .env     # completa DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run prisma:migrate:dev
npm run seed              # crea el usuario admin y carga content.json a la base de datos
npm run dev                # http://localhost:3000  (sitio) y /admin (panel)
```

> **Nota sobre este entorno de trabajo (Claude):** el sandbox en el que se
> escribió este código no tiene permitido descargar el motor de Prisma
> (`binaries.prisma.sh` está bloqueado por la política de red de este
> entorno), así que `npm install` no pudo correr `prisma generate` aquí. Se
> probó por separado toda la lógica que no depende de ese binario (JWT,
> bcrypt, validación de contenido) y funcionó correctamente. En tu
> computador o en Render, donde el acceso a internet es normal, el `npm
> install` / `prisma generate` debería completarse sin problema — aun así,
> prueba el flujo de login y guardado una vez instalado antes de darlo por
> cerrado.

## Variables de entorno (`.env`)

| Variable | Qué es |
|---|---|
| `DATABASE_URL` | Cadena de conexión Postgres (Neon u otro proveedor) |
| `JWT_SECRET` | Secreto para firmar las sesiones del panel — genera uno único y largo |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Credenciales del cliente, usadas solo por `npm run seed` para crear la cuenta |
| `PORT` | Puerto local (Render lo define solo en producción) |

## Plan de despliegue sugerido

**Objetivo:** reemplazar el hosting actual (≈USD 30/mes, incluye despliegue y
correo) por algo más barato sin sacrificar seguridad ni estabilidad.

1. **Base de datos — Neon (gratis):**
   - Crear cuenta en neon.tech, un proyecto nuevo, copiar el `DATABASE_URL`.
   - Plan gratuito: suficiente de sobra para este sitio (es una sola fila de
     contenido + un usuario admin).

2. **Backend + sitio — Render:**
   - Crear un "Web Service" nuevo apuntando a este repo de GitHub.
   - Build command: `npm install && npm run prisma:migrate deploy` (o dejar
     `postinstall` que ya corre `prisma generate`; agregar `prisma migrate
     deploy` al build command para aplicar el esquema).
   - Start command: `npm start`.
   - Variables de entorno: las mismas del `.env` (`DATABASE_URL`, `JWT_SECRET`,
     `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
   - Plan **Starter** de Render (~USD 7/mes) es suficiente — el mismo que ya
     usas para codigosimple.cl. El plan gratuito de Render "duerme" el
     servicio tras inactividad, lo que haría que el sitio tarde en cargar la
     primera visita del día; para un sitio de cara al cliente no se
     recomienda.
   - Después del primer deploy, correr una vez `npm run seed` (Render permite
     ejecutar comandos one-off desde su dashboard, o puedes agregarlo
     temporalmente al build command y quitarlo después).

3. **Dominio y correo:**
   - El dominio se apunta a Render (registro CNAME/A según indique Render).
   - **El correo NO se migra** — Render no ofrece hosting de correo. Si el
     correo de Alfapymes vive en el mismo proveedor que cobra los USD 30/mes,
     hay que separarlo: mantener el correo donde está (o moverlo a algo como
     Zoho Mail gratis, o Google Workspace si quieren algo más robusto) y solo
     mover el **hosting web** a Render. Antes de cancelar el hosting actual,
     confirma con el proveedor qué pasa con las cuentas de correo existentes.

4. **Costo estimado nuevo:** ~USD 7/mes (Render) + USD 0 (Neon, plan gratis) +
   lo que cueste el correo por separado (a menudo gratis o unos pocos
   dólares) — en la mayoría de los casos, bajo el USD 30/mes actual.

## Seguridad

- Helmet con cabeceras de seguridad y una Content-Security-Policy ajustada a
  los recursos reales del sitio (Google Fonts, imágenes propias).
- Rate limiting en el login (10 intentos / 15 min por IP) para dificultar
  fuerza bruta sobre la contraseña.
- Contraseña del admin guardada con bcrypt (nunca en texto plano).
- Sesión del panel expira a las 8 horas.
- El contenido que llega desde el panel se valida en el servidor antes de
  guardarse (tipos y tamaños razonables) para evitar que un error de
  formato deje el sitio roto.
