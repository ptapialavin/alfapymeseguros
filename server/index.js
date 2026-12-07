require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');

const prisma = require('./prisma');
const { firmarToken, requireAuth } = require('./auth');
const { validarContenido } = require('./validarContenido');
const { validarMensaje, ESTADOS_VALIDOS } = require('./validarMensaje');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');

// Detrás del proxy de Render hay que confiar en X-Forwarded-For; si no, el
// rate limit vería la IP del proxy para todos los visitantes.
app.set('trust proxy', 1);

// Endpoint liviano para el monitor de uptime (no toca la base de datos, así
// Neon puede suspenderse cuando no hay tráfico real).
app.get('/healthz', (req, res) => res.type('text').send('ok'));

// --- Seguridad base -------------------------------------------------------
app.use(
  helmet({
    // El sitio carga Google Fonts e imágenes propias; una CSP por defecto
    // muy estricta rompería eso, así que se relaja solo lo necesario.
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'script-src': ["'self'"],
        'style-src': ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:', 'https:'],
      },
    },
  })
);
app.use(express.json({ limit: '1mb' }));

// Limita intentos de login para dificultar fuerza bruta sobre la contraseña
// del cliente.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos e intenta de nuevo.' },
});

// Limita los envíos del formulario público para que no se use el endpoint
// para spamear la base de datos. Es más permisivo que el de login porque acá
// sí se espera tráfico normal de visitantes.
const mensajeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Espera unos minutos e intenta de nuevo.' },
});

// --- Contenido público -----------------------------------------------------
// El sitio (content-loader.js) consulta esto en vez del content.json estático.
app.get('/api/content', async (req, res) => {
  try {
    const row = await prisma.siteContent.findUnique({ where: { id: 1 } });
    if (!row) return res.status(404).json({ error: 'Sin contenido publicado' });
    res.set('Cache-Control', 'no-store');
    res.json(row.data);
  } catch (err) {
    console.error('Error leyendo contenido:', err);
    res.status(500).json({ error: 'Error interno al leer el contenido' });
  }
});

// --- Mensajes de los formularios del sitio (público para recibir, protegido
// para listar/gestionar) -----------------------------------------------------
app.post('/api/mensajes', mensajeLimiter, async (req, res) => {
  const errorValidacion = validarMensaje(req.body);
  if (errorValidacion) {
    return res.status(400).json({ error: `Datos inválidos: ${errorValidacion}` });
  }

  try {
    const mensaje = await prisma.mensaje.create({
      data: { tipo: req.body.tipo, asunto: req.body.asunto, datos: req.body.datos },
    });
    res.status(201).json({ ok: true, id: mensaje.id });
  } catch (err) {
    console.error('Error guardando mensaje:', err);
    res.status(500).json({ error: 'Error interno al guardar el mensaje' });
  }
});

app.get('/api/admin/mensajes', requireAuth, async (req, res) => {
  try {
    const mensajes = await prisma.mensaje.findMany({ orderBy: { createdAt: 'desc' } });
    res.set('Cache-Control', 'no-store');
    res.json(mensajes);
  } catch (err) {
    console.error('Error leyendo mensajes:', err);
    res.status(500).json({ error: 'Error interno al leer los mensajes' });
  }
});

app.patch('/api/admin/mensajes/:id', requireAuth, async (req, res) => {
  if (!ESTADOS_VALIDOS.includes(req.body?.estado)) {
    return res.status(400).json({ error: `"estado" debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}` });
  }
  try {
    const mensaje = await prisma.mensaje.update({
      where: { id: req.params.id },
      data: { estado: req.body.estado },
    });
    res.json(mensaje);
  } catch (err) {
    res.status(404).json({ error: 'Mensaje no encontrado' });
  }
});

app.delete('/api/admin/mensajes/:id', requireAuth, async (req, res) => {
  try {
    await prisma.mensaje.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: 'Mensaje no encontrado' });
  }
});

// --- Login -------------------------------------------------------------
app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
  }

  const usuario = await prisma.adminUser.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!usuario) {
    return res.status(401).json({ error: 'Credenciales incorrectas' });
  }

  const ok = await bcrypt.compare(password, usuario.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: 'Credenciales incorrectas' });
  }

  const token = firmarToken(usuario);
  res.json({ token, email: usuario.email });
});

// Permite al panel verificar si el token guardado en el navegador sigue
// siendo válido al recargar la página, sin reintentar login.
app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ email: req.usuario.email });
});

// --- Edición de contenido (protegida) --------------------------------------
app.put('/api/admin/content', requireAuth, async (req, res) => {
  const errorValidacion = validarContenido(req.body);
  if (errorValidacion) {
    return res.status(400).json({ error: `Contenido inválido: ${errorValidacion}` });
  }

  try {
    const row = await prisma.siteContent.upsert({
      where: { id: 1 },
      update: { data: req.body },
      create: { id: 1, data: req.body },
    });

    // Mejor esfuerzo: deja también una copia en disco como respaldo estático
    // (usada por content-loader.js solo si /api/content llegara a fallar).
    // Si esto falla no debe impedir que el guardado real (en la BD) se reporte
    // como exitoso.
    try {
      fs.writeFileSync(
        path.join(ROOT, 'content.json'),
        JSON.stringify(req.body, null, 2)
      );
    } catch (errDisco) {
      console.warn('No se pudo escribir el respaldo content.json en disco:', errDisco);
    }

    res.json({ ok: true, updatedAt: row.updatedAt });
  } catch (err) {
    console.error('Error guardando contenido:', err);
    res.status(500).json({ error: 'Error interno al guardar el contenido' });
  }
});

// --- Archivos estáticos (sitio público + panel admin) ----------------------
app.use(express.static(ROOT, { extensions: ['html'] }));

app.get('/admin', (req, res) => {
  res.sendFile(path.join(ROOT, 'admin.html'));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Alfapymes escuchando en el puerto ${PORT}`);
});
