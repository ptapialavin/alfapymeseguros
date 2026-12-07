const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = '8h'; // suficiente para una sesión de trabajo del cliente

if (!JWT_SECRET) {
  // Se valida al cargar el módulo para fallar rápido y claro si falta la env var,
  // en vez de emitir tokens con un secreto vacío o por defecto.
  throw new Error('Falta la variable de entorno JWT_SECRET');
}

function firmarToken(usuario) {
  return jwt.sign({ sub: usuario.id, email: usuario.email }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

// Middleware: exige un Authorization: Bearer <token> válido.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [tipo, token] = header.split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'No autenticado' });
  }

  try {
    req.usuario = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Sesión inválida o expirada' });
  }
}

module.exports = { firmarToken, requireAuth };
