// Pure JavaScript inference. No network calls or native dependencies.
const SUPPORTED_PREPROCESSING = [
  'ascii_lowercase_words_unigram_bigram_sublinear_tf_l2_v1',
  'unicode_nfkd_ascii_words_unigram_bigram_sublinear_tf_l2_v1',
];

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateModel(model) {
  if (!isPlainObject(model)) {
    throw new Error('Unsupported sentiment model format: model must be an object');
  }
  if (model.schema_version !== 1) {
    throw new Error('Unsupported sentiment model format: schema_version must be 1');
  }
  if (!SUPPORTED_PREPROCESSING.includes(model.preprocessing)) {
    throw new Error('Unsupported sentiment model format: unknown preprocessing');
  }

  const { labels, vocabulary, idf, weights, bias } = model;

  if (
    !Array.isArray(labels) ||
    labels.length === 0 ||
    labels.some((label) => typeof label !== 'string' || !label.trim())
  ) {
    throw new Error('Invalid sentiment model: labels must be a non-empty array of strings');
  }
  if (new Set(labels).size !== labels.length) {
    throw new Error('Invalid sentiment model: labels must be unique');
  }

  if (!isPlainObject(vocabulary) || Object.keys(vocabulary).length === 0) {
    throw new Error('Invalid sentiment model: vocabulary must be a non-empty object');
  }

  if (
    !Array.isArray(idf) ||
    idf.length === 0 ||
    idf.some((value) => typeof value !== 'number' || !Number.isFinite(value))
  ) {
    throw new Error('Invalid sentiment model: idf must be a non-empty array of finite numbers');
  }

  const featureCount = idf.length;
  const seenIndices = new Set();
  for (const [gram, index] of Object.entries(vocabulary)) {
    if (!Number.isInteger(index) || index < 0 || index >= featureCount) {
      throw new Error(
        `Invalid sentiment model: vocabulary index for "${gram}" is out of range`,
      );
    }
    if (seenIndices.has(index)) {
      throw new Error('Invalid sentiment model: vocabulary indices must be unique');
    }
    seenIndices.add(index);
  }

  if (!Array.isArray(weights) || weights.length !== labels.length) {
    throw new Error('Invalid sentiment model: weights must contain one row per label');
  }
  for (const row of weights) {
    if (
      !Array.isArray(row) ||
      row.length !== featureCount ||
      row.some((value) => typeof value !== 'number' || !Number.isFinite(value))
    ) {
      throw new Error(
        'Invalid sentiment model: each weight row must contain finite numbers matching idf length',
      );
    }
  }

  if (
    !Array.isArray(bias) ||
    bias.length !== labels.length ||
    bias.some((value) => typeof value !== 'number' || !Number.isFinite(value))
  ) {
    throw new Error('Invalid sentiment model: bias must contain one finite number per label');
  }

  const aliases = model.aliases === undefined ? {} : model.aliases;
  if (
    !isPlainObject(aliases) ||
    Object.values(aliases).some((value) => typeof value !== 'string')
  ) {
    throw new Error('Invalid sentiment model: aliases must be an object of strings');
  }

  return { aliases };
}

function createSentimentClassifier(model) {
  const { aliases } = validateModel(model);
  const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const experimental = model.status !== 'production';

  return function classify(text) {
    if (typeof text !== 'string') throw new TypeError('text must be a string');
    const normalized = model.preprocessing.startsWith('unicode_')
      ? text.replace(/<[^>]*>/g, ' ').normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '').toLowerCase()
      : text.toLowerCase();
    const words = (normalized.match(/[a-z0-9]+/g) || [])
      .map(w => owns(aliases, w) ? aliases[w] : w);
    const grams = words.concat(words.slice(1).map((w, i) => words[i] + ' ' + w));
    const counts = new Map();
    for (const gram of grams) {
      if (owns(model.vocabulary, gram)) {
        const index = model.vocabulary[gram];
        counts.set(index, (counts.get(index) || 0) + 1);
      }
    }
    if (counts.size === 0) {
      return {label: null, status: words.length ? 'unknown_vocabulary' : 'empty_input',
        scores: null, scoreType: 'none', experimental};
    }
    const values = Array.from(counts, ([i, count]) =>
      [i, (1 + Math.log(count)) * model.idf[i]]);
    const norm = Math.sqrt(values.reduce((sum, pair) => sum + pair[1] ** 2, 0));
    if (!Number.isFinite(norm) || norm === 0) {
      return {label: null, status: 'zero_norm', scores: null, scoreType: 'none', experimental};
    }
    const scores = model.weights.map((weights, c) =>
      values.reduce((score, [i, value]) => score + weights[i] * value / norm, model.bias[c]));
    if (scores.some((score) => !Number.isFinite(score))) {
      return {label: null, status: 'invalid_score', scores: null, scoreType: 'none', experimental};
    }
    const best = scores.indexOf(Math.max(...scores));
    return {label: model.labels[best], status: 'predicted',
      scores, scoreType: model.algorithm === 'LinearSVC' ? 'decision_margin' : 'log_score',
      experimental};
  };
}

module.exports = {createSentimentClassifier};
