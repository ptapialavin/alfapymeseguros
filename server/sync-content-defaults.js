require('dotenv').config();

const fs = require('fs');
const path = require('path');
const prisma = require('./prisma');

/**
 * Cada vez que se agrega una sección nueva al sitio (por ejemplo "faqs"),
 * el content.json del repo se actualiza con esa sección, pero la base de
 * datos de cada entorno (local o producción) puede tener un contenido
 * publicado más antiguo que todavía no la incluye.
 *
 * Este script agrega a la base de datos SOLO las secciones de nivel
 * superior que falten (comparando contra content.json), sin tocar ni
 * sobrescribir nada que ya exista y haya sido editado desde el panel.
 */
async function main() {
  const contentPath = path.join(__dirname, '..', 'content.json');
  const plantilla = JSON.parse(fs.readFileSync(contentPath, 'utf-8'));

  const fila = await prisma.siteContent.findUnique({ where: { id: 1 } });

  if (!fila) {
    await prisma.siteContent.create({ data: { id: 1, data: plantilla } });
    console.log('No había contenido publicado: se cargó completo desde content.json.');
    return;
  }

  const actual = fila.data || {};
  const faltantes = [];
  for (const clave of Object.keys(plantilla)) {
    if (actual[clave] === undefined) {
      actual[clave] = plantilla[clave];
      faltantes.push(clave);
    }
  }

  if (faltantes.length === 0) {
    console.log('El contenido publicado ya tiene todas las secciones. No se cambió nada.');
    return;
  }

  await prisma.siteContent.update({ where: { id: 1 }, data: { data: actual } });
  console.log(`Se agregaron las secciones que faltaban: ${faltantes.join(', ')}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
