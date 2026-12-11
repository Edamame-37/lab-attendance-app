/**
 * Adapter analisis sentimen lokal untuk alasan pengajuan izin.
 * Service ini tidak melakukan network request; model dan classifier dimuat dari repository.
 */
import sentimentModule from '../../ai/sentiment';
import edomModel from '../../ai/model-edom.json';
import leaveReasonModel from '../../ai/model-leave-reason.json';

// Mengambil factory classifier dari module CommonJS agar dapat digunakan oleh source ESM.
const { createSentimentClassifier } = sentimentModule;

// Kedua model memiliki tujuan berbeda dan diinisialisasi sekali saat module dimuat.
const classifySentiment = createSentimentClassifier(edomModel);
const classifyLeaveReasonModel = createSentimentClassifier(leaveReasonModel);

const normalizeInput = (text) => {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  const normalizedText = text.trim();
  if (!normalizedText) {
    throw new Error('text must not be empty');
  }

  return normalizedText;
};

const toServiceResult = (result, unknownCategory = null) => ({
  category: result.label ?? unknownCategory,
  status: result.status,
  scores: result.scores,
  scoreType: result.scoreType,
  experimental: result.experimental,
});

/**
 * Menganalisis sentimen teks dan mengembalikan kontrak hasil yang stabil untuk UI.
 * @param {string} text teks alasan yang akan dianalisis.
 * @returns {{category: string, status: string, scores: object, scoreType: string, experimental: boolean}}
 */
export function analyzeSentiment(text) {
  return toServiceResult(classifySentiment(normalizeInput(text)));
}

/**
 * Mengklasifikasikan alasan izin secara lokal. Input di luar kosakata tetap
 * dikembalikan sebagai kasus verifikasi manual dan tidak menggagalkan submit.
 */
export function classifyLeaveReason(text) {
  return toServiceResult(
    classifyLeaveReasonModel(normalizeInput(text)),
    'Perlu Verifikasi Manual',
  );
}
