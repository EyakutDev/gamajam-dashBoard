import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import { seedFaculties } from "./seed-base";
const db = new PrismaClient();
(async () => {
  await seedFaculties(db);
  await db.user.upsert({ where: { email: "admin@gamejam.local" }, create: { email: "admin@gamejam.local", firstName: "Sistem", lastName: "Yöneticisi", systemRole: "ADMIN", passwordHash: await hash("Admin12345!") }, update: {} });
  console.log("ok");
  await db.$disconnect();
})();
