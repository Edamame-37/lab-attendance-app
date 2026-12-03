/**
 * Adapter analisis sentimen lokal untuk alasan pengajuan izin.
 * Service ini tidak melakukan network request; model dan classifier dimuat dari repository.
 */
import sentimentModule from '../../ai/sentiment';
import edomModel from '../../ai/model-edom.json';
import leaveReasonModel from '../../ai/model-leave-reason.json';

// Mengambil factory classifier dari module CommonJS agar dapat digunakan oleh source ESM.
const { createSentimentClassifier } = sentimentModule;

// Membentuk satu classifier reusable saat module pertama kali dimuat.
const classifySentiment = createSentimentClassifier(model);

/**
 * Menganalisis sentimen teks dan mengembalikan kontrak hasil yang stabil untuk UI.
 * @param {string} text teks alasan yang akan dianalisis.
 * @returns {{category: string, status: string, scores: object, scoreType: string, experimental: boolean}}
 */
export function analyzeSentiment(text) {
  // Menolak tipe selain string agar classifier tidak menerima input ambigu.
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  // Menghapus whitespace luar sebelum teks diproses model.
  const normalizedText = text.trim();
  // Menolak string kosong karena tidak memiliki sinyal sentimen.
  if (!normalizedText) {
    throw new Error('text must not be empty');
  }

  // LOCAL MODEL: Menjalankan classifier sinkron tanpa mengirim data pengguna keluar perangkat.
  const result = classifySentiment(normalizedText);

  // Memetakan hasil internal model ke bentuk yang digunakan screen izin.
  return {
    category: result.label,
    status: result.status,
    scores: result.scores,
    scoreType: result.scoreType,
    experimental: result.experimental,
  };
}
