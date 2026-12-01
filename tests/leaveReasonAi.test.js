/* global describe, test, expect */
import { analyzeSentiment, classifyLeaveReason } from '../src/services/aiService';

describe('aiService.classifyLeaveReason', () => {
  test('menolak input kosong atau bukan string', () => {
    expect(() => classifyLeaveReason('')).toThrow('text must not be empty');
    expect(() => classifyLeaveReason('   ')).toThrow('text must not be empty');
    expect(() => classifyLeaveReason(null)).toThrow('text must be a string');
  });

  test('mengklasifikasikan alasan kesehatan sebagai Sakit', () => {
    expect(
      classifyLeaveReason('Saya sedang sakit demam tinggi dan harus istirahat di kos').category,
    ).toBe('Sakit');
    expect(
      classifyLeaveReason('Saya harus kontrol ke dokter gigi di rumah sakit').category,
    ).toBe('Sakit');
  });

  test('mengklasifikasikan alasan keluarga atau duka sebagai Keluarga / Duka', () => {
    expect(
      classifyLeaveReason('Ada acara keluarga pernikahan kakak di luar kota').category,
    ).toBe('Keluarga / Duka');
    expect(
      classifyLeaveReason('Nenek saya meninggal dunia pagi ini').category,
    ).toBe('Keluarga / Duka');
  });

  test('mengklasifikasikan kegiatan kampus/lomba sebagai Dispensasi / Akademik', () => {
    expect(
      classifyLeaveReason('Izin mengikuti lomba hackathon mewakili kampus').category,
    ).toBe('Dispensasi / Akademik');
    expect(
      classifyLeaveReason('Saya menjadi panitia seminar fakultas dan membawa surat dispensasi').category,
    ).toBe('Dispensasi / Akademik');
  });

  test('mengklasifikasikan kendala perjalanan/teknis sebagai Kendala Transportasi / Teknis', () => {
    expect(
      classifyLeaveReason('Ban motor saya bocor di jalan menuju kampus').category,
    ).toBe('Kendala Transportasi / Teknis');
    expect(
      classifyLeaveReason('Terjebak banjir dan hujan deras sehingga motor mogok').category,
    ).toBe('Kendala Transportasi / Teknis');
  });

  test('mengklasifikasikan alasan tidak valid sebagai Alasan Kurang Kuat', () => {
    expect(
      classifyLeaveReason('Malas masuk praktikum hari ini').category,
    ).toBe('Alasan Kurang Kuat');
    expect(
      classifyLeaveReason('Ketiduran karena semalam begadang main game').category,
    ).toBe('Alasan Kurang Kuat');
  });

  test('mengembalikan Perlu Verifikasi Manual untuk teks di luar kosakata', () => {
    const result = classifyLeaveReason('asdfghjkl qwerty zzzzz');
    expect(result.category).toBe('Perlu Verifikasi Manual');
    expect(result.status).toBe('unknown_vocabulary');
  });

  test('tetap mempertahankan kompatibilitas analyzeSentiment EDOM lama', () => {
    const result = analyzeSentiment('praktikum sangat bermanfaat dan jelas');
    expect(result.status).toBe('predicted');
    expect(result.category).toBe('positif');
  });
});
