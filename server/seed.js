require('dotenv').config();

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const prisma = require('./prisma');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error(
      'Define ADMIN_EMAIL y ADMIN_PASSWORD en tu archivo .env antes de ejecutar el seed.'
    );
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD debe tener al menos 8 caracteres.');
  }

  const existente = await prisma.adminUser.findUnique({ where: { email } });
  if (existente) {
    console.log(`El usuario admin ${email} ya existe — no se modifica.`);
  } else {
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.adminUser.create({ data: { email, passwordHash } });
    console.log(`Usuario admin creado: ${email}`);
  }

  const contenidoExistente = await prisma.siteContent.findUnique({ where: { id: 1 } });
  if (contenidoExistente) {
    console.log('Ya existe contenido publicado en la base de datos — no se sobrescribe.');
  } else {
    const contentPath = path.join(__dirname, '..', 'content.json');
    const data = JSON.parse(fs.readFileSync(contentPath, 'utf-8'));
    await prisma.siteContent.create({ data: { id: 1, data } });
    console.log('Contenido inicial cargado desde content.json a la base de datos.');
  }
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
