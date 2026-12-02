import {
  askRagAssistant,
  isRagServiceConfigured,
  MAX_QUESTION_LENGTH,
  validateAssistantQuestion,
} from '../services/ragProxy.service.js';

/**
 * GET /api/assistant/status
 */
export function getAssistantStatus(_req, res) {
  res.status(200).json({
    status: 'ok',
    data: {
      configured: isRagServiceConfigured(),
      max_question_length: MAX_QUESTION_LENGTH,
    },
  });
}

/**
 * POST /api/assistant/chat
 */
export async function chatWithAssistant(req, res) {
  const { question, sessionId } = validateAssistantQuestion(req.body);
  const reply = await askRagAssistant({ question, sessionId });

  res.status(200).json({
    status: 'ok',
    data: reply,
  });
}
