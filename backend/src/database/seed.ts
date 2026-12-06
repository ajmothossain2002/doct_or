import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env';
import { withTransaction } from '../config/database';
import { hashPassword } from '../shared/security/password';

function resolveSeedsDir(): string {
  const local = path.join(__dirname, 'seeds');
  if (fs.existsSync(local)) return local;
  return path.resolve(process.cwd(), 'src/database/seeds');
}

export async function runSeeds(): Promise<void> {
  const seedsDir = resolveSeedsDir();
  if (!fs.existsSync(seedsDir)) {
    throw new Error(`Seeds directory not found: ${seedsDir}`);
  }

  const files = fs
    .readdirSync(seedsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  await withTransaction(async (client) => {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(seedsDir, file), 'utf-8');
      await client.query(sql);
      console.log(`Executed seed script: ${file}`);
    }

    // Bootstrap first active SUPER_ADMIN only if none exists
    const existingSuperAdmin = await client.query<{ id: string }>(
      `SELECT u.id
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.slug = 'SUPER_ADMIN' AND u.is_active = true AND u.deleted_at IS NULL
       LIMIT 1`,
    );

    if (existingSuperAdmin.rows.length === 0) {
      const passwordHash = await hashPassword(env.BOOTSTRAP_ADMIN_PASSWORD);
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, is_active, is_verified)
         VALUES ($1, $2, $3, true, true)
         ON CONFLICT (LOWER(email)) DO UPDATE SET
           is_active = true,
           deleted_at = NULL,
           updated_at = now()
         RETURNING id`,
        [env.BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase(), passwordHash, env.BOOTSTRAP_ADMIN_NAME.trim()],
      );

      const adminId = userRes.rows[0]?.id;
      const roleRes = await client.query<{ id: string }>(
        "SELECT id FROM roles WHERE slug = 'SUPER_ADMIN' LIMIT 1",
      );

      if (adminId && roleRes.rows[0]?.id) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id, assigned_by)
           VALUES ($1, $2, $1)
           ON CONFLICT (user_id, role_id) DO NOTHING`,
          [adminId, roleRes.rows[0].id],
        );
      }

      console.log(`Bootstrapped Super Admin account: ${env.BOOTSTRAP_ADMIN_EMAIL.toLowerCase()}`);
    }

    if (env.SEED_SAMPLE_DOCTOR) {
      const existingDoctor = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
        [env.SAMPLE_DOCTOR_EMAIL],
      );

      if (existingDoctor.rows.length === 0) {
        const docHash = await hashPassword(env.SAMPLE_DOCTOR_PASSWORD);
        const docRes = await client.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, is_active, is_verified)
           VALUES ($1, $2, $3, true, true)
           RETURNING id`,
          [env.SAMPLE_DOCTOR_EMAIL.trim().toLowerCase(), docHash, env.SAMPLE_DOCTOR_NAME.trim()],
        );
        const docId = docRes.rows[0]?.id;
        const roleRes = await client.query<{ id: string }>(
          "SELECT id FROM roles WHERE slug = 'DOCTOR' LIMIT 1",
        );

        if (docId && roleRes.rows[0]?.id) {
          await client.query(
            `INSERT INTO user_roles (user_id, role_id)
             VALUES ($1, $2)
             ON CONFLICT (user_id, role_id) DO NOTHING`,
            [docId, roleRes.rows[0].id],
          );
          await client.query(
            `INSERT INTO doctor_profiles (user_id, doctor_code, specialization, qualification)
             VALUES ($1, 'DOC-0001', 'General Medicine', 'MBBS, MD')
             ON CONFLICT (user_id) DO NOTHING`,
            [docId],
          );
        }
        console.log(`Seeded sample Doctor account: ${env.SAMPLE_DOCTOR_EMAIL.toLowerCase()}`);
      }
    }
  });
}

if (require.main === module) {
  runSeeds()
    .then(() => {
      console.log('Database seeding completed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seeding failed:', err);
      process.exit(1);
    });
}
