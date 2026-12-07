// Actualiza (o crea) la cuenta del admin con el ADMIN_EMAIL / ADMIN_PASSWORD
// que tengas en tu .env en este momento. A diferencia de "npm run seed"
// (que no toca un usuario que ya existe), este script SIEMPRE deja la
// contraseña igual a la del .env — úsalo cuando necesites restablecerla.
require('dotenv').config();

const bcrypt = require('bcryptjs');
const prisma = require('./prisma');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error('Define ADMIN_EMAIL y ADMIN_PASSWORD en tu .env antes de ejecutar esto.');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD debe tener al menos 8 caracteres.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const usuario = await prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, passwordHash },
  });

  console.log(`Contraseña actualizada para: ${usuario.email}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
