import { analyzeSentiment } from '../src/services/aiService';
import { createSentimentClassifier } from '../ai/sentiment';
import model from '../ai/model-edom.json';

describe('aiService.analyzeSentiment', () => {
  test('menolak input kosong atau bukan teks', () => {
    expect(() => analyzeSentiment('')).toThrow('text must not be empty');
    expect(() => analyzeSentiment('   ')).toThrow('text must not be empty');
    expect(() => analyzeSentiment(null)).toThrow('text must be a string');
    expect(() => analyzeSentiment(123)).toThrow('text must be a string');
  });

  test('mengklasifikasikan teks normal', () => {
    const result = analyzeSentiment('praktikum sangat bermanfaat dan jelas');

    expect(result.status).toBe('predicted');
    expect(result.category).toBe('positif');
    expect(result.scoreType).toBe('decision_margin');
    expect(result.experimental).toBe(true);
  });

  test('mengembalikan unknown_vocabulary untuk kata di luar vocabulary', () => {
    const result = analyzeSentiment('xylophone zzzz qqqq');

    expect(result.category).toBeNull();
    expect(result.status).toBe('unknown_vocabulary');
  });
});

describe('createSentimentClassifier', () => {
  test('menolak model dengan dimensi weights yang tidak sesuai', () => {
    const brokenModel = {
      ...model,
      weights: [model.weights[0]],
    };

    expect(() => createSentimentClassifier(brokenModel)).toThrow(/weights/);
  });

  test('mengembalikan zero_norm saat seluruh idf fitur cocok bernilai nol', () => {
    const classifier = createSentimentClassifier({
      schema_version: 1,
      status: 'test',
      algorithm: 'LinearSVC',
      labels: ['netral'],
      aliases: {},
      vocabulary: { kata: 0 },
      idf: [0],
      weights: [[0]],
      bias: [0],
      preprocessing: 'ascii_lowercase_words_unigram_bigram_sublinear_tf_l2_v1',
    });

    const result = classifier('kata');

    expect(result.status).toBe('zero_norm');
    expect(result.label).toBeNull();
  });
});
