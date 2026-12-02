import sentimentModule from '../../ai/sentiment';
import model from '../../ai/model-edom.json';

const { createSentimentClassifier } = sentimentModule;

const classifySentiment = createSentimentClassifier(model);

export function analyzeSentiment(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  const normalizedText = text.trim();
  if (!normalizedText) {
    throw new Error('text must not be empty');
  }

  const result = classifySentiment(normalizedText);

  return {
    category: result.label,
    status: result.status,
    scores: result.scores,
    scoreType: result.scoreType,
    experimental: result.experimental,
  };
}
