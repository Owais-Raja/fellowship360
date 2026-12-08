import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase, extractDatabaseName, isPlaceholderUri } from '../src/db/connect.js';
import { User } from '../src/modules/auth/User.js';
import { demoUserInputs, seedDemoUsers } from '../src/modules/auth/seedUsers.js';
import { appendAudit } from '../src/modules/audit/audit.js';
import { createSchemesModule, defineSchemeModels, seedSchemes } from '../src/modules/schemes/index.js';
import { createApplicationsModule, createDiskStorage } from '../src/modules/applications/index.js';
import { createMongooseReviewRepository, defineReviewModels } from '../src/modules/review/index.js';
import {
  createDiskManifest,
  createMongooseDemoUsers,
  loadSyntheticFiles,
  seedDemoApplications
} from '../src/modules/demo/index.js';

const ALLOWED_SEED_DATABASES = /^tribalscholar_(dev_[a-z0-9_]+|integration|demo)$/i;

async function runSeed() {
  if (isPlaceholderUri(env.mongodbUri)) {
    console.error('[seed] Aborted: configure a valid MONGODB_URI in .env before running seed.');
    process.exitCode = 1;
    return;
  }

  const targetDb = extractDatabaseName(env.mongodbUri);
  if (!ALLOWED_SEED_DATABASES.test(targetDb)) {
    console.error(`[seed] Aborted: database name "${targetDb || '(none)'}" does not match tribalscholar_* naming policy.`);
    process.exitCode = 1;
    return;
  }

  if (env.seedConfirmDb !== targetDb) {
    console.error(`[seed] Aborted: set SEED_CONFIRM_DB=${targetDb} to confirm seeding this database.`);
    process.exitCode = 1;
    return;
  }

  try {
    demoUserInputs(env);
    await connectDatabase(env.mongodbUri);
    console.log(`[seed] Guarded seed entrypoint verified for database "${targetDb}".`);
    const result = await seedDemoUsers(env);
    const models = defineSchemeModels(mongoose);
    await Promise.all(Object.values(models).map((model) => model.init()));
    const schemesModule = createSchemesModule({ db: mongoose });
    const schemes = await seedSchemes(schemesModule.repository);
    console.log(`[seed] Schemes: ${schemes.schemes.length}; cycles: ${schemes.cycles.length}. Existing published content is preserved.`);
    console.log(`[seed] Demo users: ${result.created} created, ${result.unchanged} unchanged. Existing passwords are not reset.`);

    if (env.seedApplicantPassword) {
      const applications = createApplicationsModule({ db: mongoose, env, schemes: schemesModule.service });
      await applications.initialize();
      const reviewModels = defineReviewModels(mongoose);
      await reviewModels.ReviewRecord.init();
      const reviews = createMongooseReviewRepository(reviewModels);
      const summary = await seedDemoApplications({
        databaseName: targetDb,
        confirmDb: env.seedConfirmDb,
        repository: applications.repository,
        storage: createDiskStorage({ rootDir: env.uploadDir }),
        schemes: schemesModule.service,
        users: createMongooseDemoUsers({
          User,
          connection: mongoose.connection,
          appendAudit,
          applicantPassword: env.seedApplicantPassword
        }),
        files: await loadSyntheticFiles(),
        manifest: createDiskManifest(env.uploadDir),
        reviews,
        log: console.log
      });
      console.log(`[seed] Applications: ${summary.created.length} created, ${summary.skipped.length} unchanged; ${summary.files} files.`);
    } else {
      console.log('[seed] Applications: skipped (set SEED_APPLICANT_PASSWORD to seed demo applications and files).');
    }
  } catch (error) {
    console.error(`[seed] Failed (${error.name}). Check database availability and seed configuration; no credentials are logged.`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

runSeed();
