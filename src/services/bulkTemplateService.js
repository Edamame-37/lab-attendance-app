/**
 * Service template, parsing, dan validasi CSV untuk bulk insert.
 * File ini hanya mengolah data lokal; penyimpanan Firestore dilakukan oleh labService.
 */
import { Platform, Share } from 'react-native';

// Mendefinisikan urutan kolom, label UI, kewajiban, dan batas numerik setiap tipe data.
export const BULK_FIELD_CONFIG = {
    labs: [
        { key: 'code', label: 'Kode Lab', required: true },
        { key: 'name', label: 'Nama Lab', required: true },
        { key: 'address', label: 'Alamat', required: false },
        { key: 'latitude', label: 'Latitude', required: true, numeric: true, min: -90, max: 90 },
        { key: 'longitude', label: 'Longitude', required: true, numeric: true, min: -180, max: 180 },
        { key: 'radiusMeters', label: 'Radius (meter)', required: true, numeric: true, minExclusive: 0 },
        { key: 'gracePeriodMinutes', label: 'Grace Period (menit)', required: true, numeric: true, min: 0 },
        { key: 'lateFineAmount', label: 'Denda Tetap (Rupiah)', required: true, numeric: true, min: 0 },
    ],
    students: [
        { key: 'nomorInduk', label: 'NIM', required: true },
        { key: 'nama', label: 'Nama Praktikan', required: true },
        { key: 'kelas', label: 'Kelas', required: true },
        { key: 'email', label: 'Email', required: false },
        { key: 'uid', label: 'Firebase UID', required: false },
    ],
    asprak: [
        { key: 'nomorInduk', label: 'Nomor Induk', required: true },
        { key: 'nama', label: 'Nama Asprak', required: true },
        { key: 'email', label: 'Email', required: false },
        { key: 'uid', label: 'Firebase UID', required: false },
    ],
};

// Menyediakan satu baris contoh valid untuk setiap template CSV.
const TEMPLATE_EXAMPLES = {
    labs: [
        ['RPL-01', 'Lab RPL 1', 'Gedung E Lantai 2', '-7.0519000', '110.4408000', '50', '15', '10000'],
    ],
    students: [
        ['24060124120001', 'Ahmad Fauzi', 'TI-3A', 'ahmad@example.com', ''],
    ],
    asprak: [
        ['19950312', 'Rian Pratama', 'rian@example.com', ''],
    ],
};

/** Memastikan caller hanya menggunakan tipe bulk yang didukung. */
const assertBulkType = (type) => {
    if (!Object.hasOwn(BULK_FIELD_CONFIG, type)) {
        throw new Error('Tipe bulk insert tidak dikenali.');
    }
};

/** Meng-escape satu cell sesuai aturan CSV RFC-style. */
const escapeCsvCell = (value) => {
    // Nilai nullish ditulis sebagai cell kosong.
    const text = String(value ?? '');
    // Cell dengan koma, kutip, atau newline wajib dibungkus quote dan menggandakan quote internal.
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Membentuk teks template CSV lengkap dengan header dan contoh. */
export const getBulkTemplateContent = (type) => {
    // Menolak tipe sebelum membaca konfigurasi dinamis.
    assertBulkType(type);
    // Urutan header mengikuti konfigurasi agar parser dan template konsisten.
    const headers = BULK_FIELD_CONFIG[type].map((field) => field.key);
    // Meng-escape setiap cell lalu menggabungkan row dengan newline.
    return [headers, ...TEMPLATE_EXAMPLES[type]]
        .map((row) => row.map(escapeCsvCell).join(','))
        .join('\n');
};

// Alias eksplisit untuk caller yang meminta contoh, dengan isi sama seperti template.
export const getBulkExampleContent = (type) => getBulkTemplateContent(type);

/** Men-download template pada web atau membuka share sheet pada native. */
export const downloadBulkTemplate = async(type) => {
    // Memastikan type aman digunakan untuk nama file dan lookup konfigurasi.
    assertBulkType(type);
    // Menyiapkan konten dan nama file deterministik.
    const csvContent = getBulkTemplateContent(type);
    const fileName = `template-bulk-${type}.csv`;

    // WEB API: Browser menggunakan Blob dan anchor sementara untuk download langsung.
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = fileName;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        // Membersihkan node dan object URL setelah klik dipicu.
        anchor.remove();
        URL.revokeObjectURL(objectUrl);
        return { success: true, fileName };
    }

    // DEVICE API: Native memakai share sheet karena tidak memiliki DOM download.
    await Share.share({
        title: fileName,
        message: `${fileName}\n\n${csvContent}`,
    }, { dialogTitle: `Bagikan ${fileName}` }, );
    return { success: true, fileName };
};

/** Parser CSV karakter-per-karakter yang mendukung quoted cell dan escaped quote. */
const parseCsvRows = (rawText) => {
    // Menyimpan hasil akhir, row aktif, cell aktif, dan status quoted section.
    const rows = [];
    let row = [];
    let cell = '';
    let insideQuotes = false;

    // Membaca seluruh input sekali agar delimiter di dalam quote tidak dipisahkan.
    for (let index = 0; index < rawText.length; index += 1) {
        const character = rawText[index];
        const nextCharacter = rawText[index + 1];

        // Quote ganda di dalam quoted cell direduksi menjadi satu karakter quote.
        if (character === '"') {
            if (insideQuotes && nextCharacter === '"') {
                cell += '"';
                index += 1;
            } else {
                insideQuotes = !insideQuotes;
            }
            continue;
        }

        // Koma hanya menjadi delimiter ketika parser berada di luar quote.
        if (!insideQuotes && character === ',') {
            row.push(cell.trim());
            cell = '';
            continue;
        }

        // Newline menyelesaikan row; CRLF dihitung sebagai satu delimiter.
        if (!insideQuotes && (character === '\n' || character === '\r')) {
            if (character === '\r' && nextCharacter === '\n') index += 1;
            row.push(cell.trim());
            rows.push(row);
            row = [];
            cell = '';
            continue;
        }

        // Karakter biasa ditambahkan ke cell aktif.
        cell += character;
    }

    // Quote yang tidak ditutup menunjukkan file CSV rusak.
    if (insideQuotes) throw new Error('Format CSV tidak valid: tanda kutip belum ditutup.');
    // Menyimpan row terakhir yang tidak diakhiri newline.
    if (cell.length > 0 || row.length > 0) {
        row.push(cell.trim());
        rows.push(row);
    }

    // Menghapus row kosong agar tidak menjadi staging item palsu.
    return rows.filter((currentRow) => currentRow.some((value) => value !== ''));
};

/** Mengembalikan nama field numerik yang melanggar tipe atau batas konfigurasi. */
const getInvalidFields = (fields, data) => fields
    .filter((field) => {
        // Field non-numerik atau kosong tidak diperiksa pada tahap numeric validation.
        if (!field.numeric || data[field.key] === '') return false;
        // Mendukung angka desimal berkoma sebelum dikonversi.
        const numericValue = Number(String(data[field.key]).replace(',', '.'));
        // Memeriksa finite number dan seluruh batas yang dideklarasikan field.
        if (!Number.isFinite(numericValue)) return true;
        if (field.min !== undefined && numericValue < field.min) return true;
        if (field.max !== undefined && numericValue > field.max) return true;
        if (field.minExclusive !== undefined && numericValue <= field.minExclusive) return true;
        return false;
    })
    .map((field) => field.key);

/** Memvalidasi satu row hasil parsing terhadap konfigurasi tipe bulk. */
export const validateBulkRowData = (type, data) => {
    assertBulkType(type);
    const fields = BULK_FIELD_CONFIG[type];
    // Mengumpulkan field required yang nilainya kosong setelah trim.
    const missingFields = fields
        .filter((field) => field.required && !String(data?.[field.key] ?? '').trim())
        .map((field) => field.key);
    // Memisahkan error numerik agar UI dapat memberi penjelasan tepat.
    const invalidFields = getInvalidFields(fields, data || {});

    // Mengembalikan detail error dan flag ringkas untuk staging list.
    return {
        missingFields,
        invalidFields,
        isValid: missingFields.length === 0 && invalidFields.length === 0,
    };
};

/** Mengubah teks CSV menjadi daftar staging row tervalidasi. */
export const parseBulkCsvText = (type, rawText) => {
    assertBulkType(type);
    // Menghapus UTF-8 BOM dan whitespace luar yang sering muncul dari spreadsheet.
    const cleanText = String(rawText ?? '').replace(/^\uFEFF/, '').trim();
    if (!cleanText) return [];

    // Memisahkan seluruh row menggunakan parser yang quote-aware.
    const parsedRows = parseCsvRows(cleanText);
    if (parsedRows.length === 0) return [];

    // Header yang diharapkan berasal dari konfigurasi tipe bulk.
    const expectedHeaders = BULK_FIELD_CONFIG[type].map((field) => field.key);
    // Menormalisasi header pertama dari kemungkinan BOM tambahan.
    const receivedHeaders = parsedRows[0].map((header, index) => (
        index === 0 ? header.replace(/^\uFEFF/, '').trim() : header.trim()
    ));
    // Seluruh kolom wajib tersedia walaupun urutannya boleh berbeda.
    const missingHeaders = expectedHeaders.filter((header) => !receivedHeaders.includes(header));
    if (missingHeaders.length > 0) {
        throw new Error(`Header CSV belum lengkap: ${missingHeaders.join(', ')}.`);
    }

    // Mengubah setiap data row menjadi object staging dengan ID deterministik.
    return parsedRows.slice(1).map((values, rowIndex) => {
        // Mencocokkan cell berdasarkan nama header, bukan hanya posisi fixed.
        const data = expectedHeaders.reduce((result, header) => {
            const sourceIndex = receivedHeaders.indexOf(header);
            result[header] = sourceIndex >= 0 ? String(values[sourceIndex] ?? '').trim() : '';
            return result;
        }, {});
        // Menilai kelengkapan dan validitas sebelum row ditampilkan untuk review.
        const validation = validateBulkRowData(type, data);

        return {
            rowId: `${type}-${rowIndex + 1}`,
            status: 'accepted',
            data,
            ...validation,
        };
    });
};
