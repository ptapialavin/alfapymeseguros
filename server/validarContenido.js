// Validación defensiva del JSON que llega desde el panel admin antes de
// guardarlo. No es exhaustiva, pero evita que un error de formato (o un
// payload malicioso) deje el content.json corrupto o con tipos inesperados.

function esTextoCorto(valor, maxLen = 2000) {
  return typeof valor === 'string' && valor.length <= maxLen;
}

function validarCompania(c, i) {
  if (typeof c !== 'object' || c === null) {
    return `companias[${i}] debe ser un objeto`;
  }
  if (!esTextoCorto(c.nombre, 200)) return `companias[${i}].nombre inválido`;
  if (!esTextoCorto(c.logoUrl, 500)) return `companias[${i}].logoUrl inválido`;
  for (const campo of ['pagarUrl', 'siniestroUrl', 'patpacUrl']) {
    if (c[campo] !== undefined && !esTextoCorto(c[campo], 1000)) {
      return `companias[${i}].${campo} inválido`;
    }
  }
  return null;
}

function validarFaq(f, i) {
  if (typeof f !== 'object' || f === null) {
    return `faqs[${i}] debe ser un objeto`;
  }
  if (!esTextoCorto(f.pregunta, 300)) return `faqs[${i}].pregunta inválida`;
  if (!esTextoCorto(f.respuesta, 3000)) return `faqs[${i}].respuesta inválida`;
  return null;
}

function validarContenido(data) {
  if (typeof data !== 'object' || data === null) return 'El contenido debe ser un objeto';

  if (typeof data.site !== 'object' || data.site === null) return 'Falta "site"';
  if (!esTextoCorto(data.site.logoUrl, 500)) return 'site.logoUrl inválido';
  if (!esTextoCorto(data.site.whatsappUrl, 300)) return 'site.whatsappUrl inválido';
  if (!esTextoCorto(data.site.email, 300)) return 'site.email inválido';

  if (typeof data.hero !== 'object' || data.hero === null) return 'Falta "hero"';
  if (!esTextoCorto(data.hero.eyebrow, 200)) return 'hero.eyebrow inválido';
  if (!esTextoCorto(data.hero.titulo, 300)) return 'hero.titulo inválido';
  if (!esTextoCorto(data.hero.bajada, 2000)) return 'hero.bajada inválido';
  if (data.hero.imagenUrl !== undefined && !esTextoCorto(data.hero.imagenUrl, 500)) {
    return 'hero.imagenUrl inválido';
  }

  if (!Array.isArray(data.companias)) return 'Falta "companias" (debe ser un arreglo)';
  for (let i = 0; i < data.companias.length; i++) {
    const err = validarCompania(data.companias[i], i);
    if (err) return err;
  }

  if (!Array.isArray(data.faqs)) return 'Falta "faqs" (debe ser un arreglo)';
  for (let i = 0; i < data.faqs.length; i++) {
    const err = validarFaq(data.faqs[i], i);
    if (err) return err;
  }

  return null; // null = sin errores
}

module.exports = { validarContenido };
