// Cliente único de Prisma, reutilizado en toda la app para no abrir
// múltiples conexiones a la base de datos.
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

module.exports = prisma;
