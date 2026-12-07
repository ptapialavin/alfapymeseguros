// Validación del payload que envían los formularios públicos del sitio
// (cotizar, contacto, inspección) al guardarse como un "Mensaje" en la base
// de datos. Es intencionalmente estricta en tamaños para evitar que alguien
// use el endpoint público para llenar la base de datos con basura.

const TIPOS_VALIDOS = ['cotizacion', 'contacto', 'inspeccion'];
const ESTADOS_VALIDOS = ['nuevo', 'gestion', 'cerrado'];

function esTextoCorto(valor, maxLen) {
  return typeof valor === 'string' && valor.trim().length > 0 && valor.length <= maxLen;
}

function validarMensaje(body) {
  if (typeof body !== 'object' || body === null) return 'El mensaje debe ser un objeto';

  if (!TIPOS_VALIDOS.includes(body.tipo)) return 'tipo inválido';
  if (!esTextoCorto(body.asunto, 200)) return 'asunto inválido';

  if (!Array.isArray(body.datos)) return 'Falta "datos" (debe ser un arreglo)';
  if (body.datos.length === 0 || body.datos.length > 20) return '"datos" tiene un tamaño inválido';

  for (let i = 0; i < body.datos.length; i++) {
    const par = body.datos[i];
    if (!Array.isArray(par) || par.length !== 2) return `datos[${i}] debe ser [etiqueta, valor]`;
    const [etiqueta, valor] = par;
    if (typeof etiqueta !== 'string' || etiqueta.length > 200) return `datos[${i}] etiqueta inválida`;
    if (typeof valor !== 'string' || valor.length > 2000) return `datos[${i}] valor inválido`;
  }

  return null; // null = sin errores
}

module.exports = { validarMensaje, TIPOS_VALIDOS, ESTADOS_VALIDOS };
