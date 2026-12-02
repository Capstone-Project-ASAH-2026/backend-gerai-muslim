import { env } from '../config/env.js';
import { AppError } from '../utils/validators.js';

export const MAX_QUESTION_LENGTH = 500;

export function isRagServiceConfigured() {
  return Boolean(env.ragApiUrl);
}

/**
 * Validasi ketat input pertanyaan sebelum dikirim ke API model AI.
 */
export function validateAssistantQuestion(body = {}) {
  if (typeof body?.question !== 'string') {
    throw new AppError('Kolom pertanyaan (question) wajib diisi', 400, [
      { field: 'question', message: 'Pertanyaan tidak boleh kosong' },
    ]);
  }

  const question = body.question.trim();
  if (!question) {
    throw new AppError('Pertanyaan tidak boleh kosong', 400, [
      { field: 'question', message: 'Pertanyaan tidak boleh kosong' },
    ]);
  }

  if (question.length > MAX_QUESTION_LENGTH) {
    throw new AppError(
      `Pertanyaan terlalu panjang (maksimal ${MAX_QUESTION_LENGTH} karakter)`,
      400,
      [{ field: 'question', message: `Maksimal ${MAX_QUESTION_LENGTH} karakter` }]
    );
  }

  const sessionId =
    typeof body?.session_id === 'string' && body.session_id.trim()
      ? body.session_id.trim().slice(0, 80)
      : 'web-guest';

  return { question, sessionId };
}

/**
 * Meneruskan pertanyaan pelanggan ke REST API layanan AI RAG (FastAPI/Flask)
 * dengan timeout terkontrol dan fallback 503 ramah apabila layanan AI tidak tersedia.
 */
export async function askRagAssistant({ question, sessionId }) {
  if (!isRagServiceConfigured()) {
    throw new AppError(
      'Asisten belanja sedang tidak tersedia sementara. Silakan gunakan pencarian katalog atau hubungi admin WhatsApp.',
      503
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.ragTimeoutMs);

  try {
    const response = await fetch(`${env.ragApiUrl}/chat`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ question, session_id: sessionId }),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.answer) {
      throw new AppError(
        'Asisten belanja sedang mengalami kendala memproses jawaban. Silakan coba beberapa saat lagi atau cari langsung di katalog.',
        503
      );
    }

    return {
      answer: String(data.answer),
      is_out_of_scope: Boolean(data.is_out_of_scope),
      sources: Array.isArray(data.sources) ? data.sources : [],
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      'Asisten belanja sedang tidak tersedia sementara. Fitur pencarian katalog dan belanja tetap berjalan normal.',
      503
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pemicu sinkronisasi opsional ke layanan RAG saat admin menambah/mengubah produk.
 */
export async function triggerRagProductSync() {
  if (!isRagServiceConfigured()) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${env.ragApiUrl}/sync-products`, {
      method: 'POST',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
