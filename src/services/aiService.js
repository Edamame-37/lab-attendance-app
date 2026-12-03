import sentimentModule from '../../ai/sentiment';
import edomModel from '../../ai/model-edom.json';
import leaveReasonModel from '../../ai/model-leave-reason.json';

const { createSentimentClassifier } = sentimentModule;

const classifyEdomSentiment = createSentimentClassifier(edomModel);
const classifyLeaveModel = createSentimentClassifier(leaveReasonModel);

const MIN_LEAVE_DECISION_MARGIN = 0.2;

export function analyzeSentiment(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  const normalizedText = text.trim();
  if (!normalizedText) {
    throw new Error('text must not be empty');
  }

  const result = classifyEdomSentiment(normalizedText);

  return {
    category: result.label,
    status: result.status,
    scores: result.scores,
    scoreType: result.scoreType,
    experimental: result.experimental,
  };
}

export function classifyLeaveReason(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  const normalizedText = text.trim();
  if (!normalizedText) {
    throw new Error('text must not be empty');
  }

  const result = classifyLeaveModel(normalizedText);
  const topScore =
    Array.isArray(result.scores) && result.scores.length > 0
      ? Math.max(...result.scores)
      : null;

  if (
    result.status !== 'predicted' ||
    !result.label ||
    topScore === null ||
    topScore < MIN_LEAVE_DECISION_MARGIN
  ) {
    return {
      category: 'Perlu Verifikasi Manual',
      status: result.status === 'predicted' ? 'low_confidence' : result.status,
      scores: result.scores,
      scoreType: result.scoreType || 'none',
      experimental: false,
    };
  }

  return {
    category: result.label,
    status: result.status,
    scores: result.scores,
    scoreType: result.scoreType,
    experimental: result.experimental,
  };
}
