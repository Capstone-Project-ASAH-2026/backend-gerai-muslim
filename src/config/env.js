import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-jwt-secret-gerai-muslim',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  adminDefaultEmail: process.env.ADMIN_DEFAULT_EMAIL || 'admin@geraimuslim.id',
  adminDefaultPassword: process.env.ADMIN_DEFAULT_PASSWORD || 'AdminGeraiMuslim123!',
  midtransServerKey: (process.env.MIDTRANS_SERVER_KEY || '').trim(),
  midtransClientKey: (process.env.MIDTRANS_CLIENT_KEY || '').trim(),
  midtransIsProduction: String(process.env.MIDTRANS_IS_PRODUCTION || 'false').toLowerCase() === 'true',
  paymentSimulationSecret: (process.env.PAYMENT_SIMULATION_SECRET || 'dev-sandbox-simulation-secret').trim(),
  ragApiUrl: (process.env.RAG_API_URL || '').trim().replace(/\/+$/, ''),
  ragTimeoutMs: Math.max(2000, Number(process.env.RAG_TIMEOUT_MS) || 15000),
  streamlitDashboardUrl: (process.env.STREAMLIT_DASHBOARD_URL || '').trim(),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  // AI-Service untuk Asisten Draft Caption Promosi (NF-AD-06). Bila kosong, memakai RAG_API_URL.
  aiServiceUrl: (process.env.AI_SERVICE_URL || process.env.RAG_API_URL || '').trim().replace(/\/+$/, ''),
  aiServiceCaptionPath: `/${(process.env.AI_SERVICE_CAPTION_PATH || 'caption').trim().replace(/^\/+/, '')}`,
  aiServiceTimeoutMs: Math.max(2000, Number(process.env.AI_SERVICE_TIMEOUT_MS) || 20000),
};
