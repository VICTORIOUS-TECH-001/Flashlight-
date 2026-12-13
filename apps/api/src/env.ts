export type R2ObjectLike = {
  body: ReadableStream<Uint8Array> | null;
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string; cacheControl?: string };
};

export type R2BucketLike = {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | Blob | string,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string }; customMetadata?: Record<string, string> },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectLike | null>;
  delete(key: string): Promise<unknown>;
};

export type QueueLike<T> = {
  send(message: T): Promise<unknown>;
};

export type FetcherLike = {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
};

export type ExecutionContextLike = {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
};

export type ScheduledControllerLike = {
  cron: string;
  scheduledTime: number;
};

export type MessageBatchLike<T> = {
  messages: Array<{
    body: T;
    attempts: number;
    ack(): void;
    retry(options?: { delaySeconds?: number }): void;
  }>;
};

export type EngineBindings = {
  DATABASE_URL?: string;
  CREDENTIAL_ENCRYPTION_KEY?: string;
  BOOTSTRAP_TOKEN?: string;
  FIRE_COUNSEL_API_BASE_URL?: string;
  FIRE_COUNSEL_API_SECRET?: string;
  FIRE_COUNSEL_INTAKE_PATH?: string;
  GMAIL_SENDER?: string;
  GMAIL_NOTIFY_TO?: string;
  GMAIL_OAUTH_CLIENT_ID?: string;
  GMAIL_OAUTH_CLIENT_SECRET?: string;
  GMAIL_OAUTH_REFRESH_TOKEN?: string;
  GOOGLE_SERVICE_ACCOUNT_JSON?: string;
  GOOGLE_DRIVE_FOLDER_IDS?: string;
  MAX_DOCUMENT_MB?: string;
  MAX_DOCUMENT_PAGES?: string;
  APP_ENV?: string;
  MOCK_PROVIDERS?: string;
  MOCK_FIRE_COUNSEL?: string;
  TEST_FETCH?: typeof fetch;
  ALLOWED_ORIGINS?: string;
  DEMO_MODE?: string;
  DOCUMENTS: R2BucketLike;
  DOCUMENT_QUEUE?: QueueLike<ProcessingMessage>;
  ASSETS?: FetcherLike;
  DB?: unknown;
};

export type ProcessingMessage = {
  documentId: string;
  attempt: number;
  requestedAt: string;
};

export type WorkerContext = { Bindings: EngineBindings };
