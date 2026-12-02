import test from 'node:test';
import assert from 'node:assert/strict';
import {
  askRagAssistant,
  MAX_QUESTION_LENGTH,
  validateAssistantQuestion,
} from '../src/services/ragProxy.service.js';
import { AppError } from '../src/utils/validators.js';

test('validateAssistantQuestion menolak pertanyaan kosong dan terlalu panjang (>500 karakter)', () => {
  const valid = validateAssistantQuestion({ question: 'Ada buku tauhid untuk anak 5 tahun?' });
  assert.equal(valid.question, 'Ada buku tauhid untuk anak 5 tahun?');

  assert.throws(
    () => validateAssistantQuestion({ question: '   ' }),
    (err) => err instanceof AppError && err.statusCode === 400
  );

  assert.throws(
    () => validateAssistantQuestion({}),
    (err) => err instanceof AppError && err.statusCode === 400
  );

  assert.throws(
    () => validateAssistantQuestion({ question: 'a'.repeat(MAX_QUESTION_LENGTH + 1) }),
    (err) => err instanceof AppError && err.statusCode === 400
  );
});

test('askRagAssistant mengembalikan 503 fallback ramah saat layanan AI belum dikonfigurasi', async () => {
  await assert.rejects(
    () => askRagAssistant({ question: 'Berapa harga buku adab?', sessionId: 'test-session' }),
    (err) => {
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 503);
      assert.match(err.message, /tidak tersedia/i);
      return true;
    }
  );
});
