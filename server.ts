import { readFile } from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { getRequestListener } from '@hono/node-server';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { createApp } from './apps/api/src/app';
import * as schema from './apps/api/src/db/schema';
import type { EngineBindings, ProcessingMessage, R2BucketLike } from './apps/api/src/env';
import { processDocumentMessage } from './apps/api/src/services/processor';

try {
  process.loadEnvFile?.();
} catch {
  // Optional .env file may not exist; environment variables still apply.
}

function createMemoryBucket(): R2BucketLike {
  const objects = new Map<string, { bytes: Uint8Array; httpMetadata?: { contentType?: string; cacheControl?: string } }>();
  return {
    async put(key, value, options) {
      let bytes: Uint8Array;
      if (typeof value === 'string') bytes = new TextEncoder().encode(value);
      else if (value instanceof Blob) bytes = new Uint8Array(await value.arrayBuffer());
      else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
      else bytes = new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
      objects.set(key, { bytes, httpMetadata: options?.httpMetadata });
    },
    async get(key) {
      const entry = objects.get(key);
      if (!entry) return null;
      const owned = new Uint8Array(entry.bytes);
      return {
        body: new Response(owned).body,
        arrayBuffer: async () => owned.buffer,
        httpMetadata: entry.httpMetadata,
      };
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}

async function createFallbackDatabase() {
  const pg = new PGlite();
  let migration = await readFile(path.resolve(process.cwd(), 'apps/api/migrations/0001_engine.sql'), 'utf8');
  migration = migration.replace(/^CREATE EXTENSION IF NOT EXISTS pgcrypto;\s*$/m, '');
  await pg.exec(migration);
  return drizzle(pg, { schema });
}

async function createEngineBindings(): Promise<EngineBindings> {
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
  const fallbackDb = hasDatabaseUrl ? undefined : await createFallbackDatabase();
  if (!hasDatabaseUrl) {
    console.warn('[server] DATABASE_URL is not set — running with ephemeral in-memory PGlite database.');
  }

  const bindings: EngineBindings = {
    DATABASE_URL: process.env.DATABASE_URL,
    CREDENTIAL_ENCRYPTION_KEY: process.env.CREDENTIAL_ENCRYPTION_KEY,
    BOOTSTRAP_TOKEN: process.env.BOOTSTRAP_TOKEN,
    FIRE_COUNSEL_API_BASE_URL: process.env.FIRE_COUNSEL_API_BASE_URL,
    FIRE_COUNSEL_API_SECRET: process.env.FIRE_COUNSEL_API_SECRET,
    FIRE_COUNSEL_INTAKE_PATH: process.env.FIRE_COUNSEL_INTAKE_PATH || '/api/v1/admin/engine-submissions',
    GMAIL_SENDER: process.env.GMAIL_SENDER,
    GMAIL_NOTIFY_TO: process.env.GMAIL_NOTIFY_TO,
    GMAIL_OAUTH_CLIENT_ID: process.env.GMAIL_OAUTH_CLIENT_ID,
    GMAIL_OAUTH_CLIENT_SECRET: process.env.GMAIL_OAUTH_CLIENT_SECRET,
    GMAIL_OAUTH_REFRESH_TOKEN: process.env.GMAIL_OAUTH_REFRESH_TOKEN,
    GOOGLE_SERVICE_ACCOUNT_JSON: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
    GOOGLE_DRIVE_FOLDER_IDS: process.env.GOOGLE_DRIVE_FOLDER_IDS,
    MAX_DOCUMENT_MB: process.env.MAX_DOCUMENT_MB || '20',
    MAX_DOCUMENT_PAGES: process.env.MAX_DOCUMENT_PAGES || '200',
    APP_ENV: process.env.APP_ENV || (process.env.NODE_ENV === 'production' ? 'production' : 'development'),
    MOCK_PROVIDERS: process.env.MOCK_PROVIDERS ?? (process.env.CREDENTIAL_ENCRYPTION_KEY ? 'false' : 'true'),
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    DEMO_MODE: process.env.DEMO_MODE,
    DOCUMENTS: createMemoryBucket(),
    DB: fallbackDb,
  };

  bindings.DOCUMENT_QUEUE = {
    async send(message: ProcessingMessage) {
      setTimeout(() => {
        void processDocumentMessage(message, bindings).catch((error) => {
          console.error('[server] Background document job failed', error instanceof Error ? error.name : 'UnknownError');
        });
      }, 0);
    },
  };

  return bindings;
}

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';
  const env = await createEngineBindings();
  const honoApp = createApp();
  const apiListener = getRequestListener((request) => honoApp.fetch(request, env));

  const app = express();
  app.set('trust proxy', true);

  // Route API and health checks directly to Hono before Express/Vite static handlers
  // so the raw request body stream (including multipart uploads) is preserved intact.
  app.use((req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/api/')) {
      return apiListener(req, res);
    }
    next();
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, host, () => {
    console.log(`Fire Counsel Document Engine listening on http://${host}:${port}`);
  });
}

void startServer();
