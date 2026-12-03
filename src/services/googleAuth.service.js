import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { AppError } from '../utils/validators.js';

let cachedClient = null;
let cachedClientId = '';

function getOAuthClient() {
  if (!cachedClient || cachedClientId !== env.googleClientId) {
    cachedClient = new OAuth2Client(env.googleClientId);
    cachedClientId = env.googleClientId;
  }
  return cachedClient;
}

export function isGoogleAuthConfigured() {
  return Boolean(env.googleClientId);
}

/**
 * Memverifikasi ID Token (credential) dari Google Identity Services
 * terhadap GOOGLE_CLIENT_ID yang terdaftar.
 */
export async function verifyGoogleIdToken(idToken) {
  if (!isGoogleAuthConfigured()) {
    throw new AppError('Login dengan Google belum diaktifkan di server.', 503);
  }

  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw new AppError('Token autentikasi Google tidak ditemukan.', 400);
  }

  let payload;
  try {
    const client = getOAuthClient();
    const ticket = await client.verifyIdToken({
      idToken: idToken.trim(),
      audience: env.googleClientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw new AppError('Verifikasi akun Google gagal atau sesi Google sudah kedaluwarsa.', 401);
  }

  if (!payload?.sub || !payload?.email) {
    throw new AppError('Data akun Google tidak lengkap.', 401);
  }

  if (!payload.email_verified) {
    throw new AppError('Email pada akun Google Anda belum terverifikasi.', 401);
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const displayName = (payload.name || normalizedEmail.split('@')[0] || 'Pelanggan')
    .trim()
    .slice(0, 120);

  return {
    googleSub: String(payload.sub),
    email: normalizedEmail,
    name: displayName,
    avatarUrl: payload.picture ? String(payload.picture) : null,
  };
}
