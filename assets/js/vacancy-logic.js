export const DISTRICTS_BY_CITY = {
  Pasuruan: [
    'Bangil', 'Beji', 'Gempol', 'Gondang Wetan', 'Grati', 'Kejayan', 'Kraton',
    'Lekok', 'Lumbang', 'Nguling', 'Pandaan', 'Pasrepan', 'Pohjentrek', 'Prigen',
    'Purwodadi', 'Purwosari', 'Puspo', 'Rejoso', 'Rembang', 'Sukorejo', 'Tosari',
    'Tutur', 'Winongan', 'Wonorejo', 'Bugul Kidul (Kota)', 'Gadingrejo (Kota)',
    'Panggungrejo (Kota)', 'Purworejo (Kota)'
  ],
  Sidoarjo: [
    'Balongbendo', 'Buduran', 'Candi', 'Gedangan', 'Jabon', 'Krembung', 'Krian',
    'Prambon', 'Porong', 'Sedati', 'Sidoarjo', 'Sukodono', 'Taman',
    'Tanggulangin', 'Tarik', 'Tulangan', 'Waru', 'Wonoayu'
  ],
  Mojokerto: [
    'Bangsal', 'Dawarblandong', 'Dlanggu', 'Gedeg', 'Gondang', 'Jatirejo', 'Jetis',
    'Kemlagi', 'Kutorejo', 'Mojoanyar', 'Mojosari', 'Ngoro', 'Pacet', 'Pungging',
    'Puri', 'Sooko', 'Trawas', 'Trowulan', 'Kranggan (Kota)', 'Magersari (Kota)',
    'Prajurit Kulon (Kota)'
  ],
  Malang: [
    'Ampelgading', 'Bantur', 'Bululawang', 'Dampit', 'Dau', 'Donomulyo', 'Gedangan',
    'Gondanglegi', 'Jabung', 'Kalipare', 'Karangploso', 'Kasembon', 'Kepanjen',
    'Kromengan', 'Lawang', 'Ngajum', 'Ngantang', 'Pagak', 'Pagelaran', 'Pakis',
    'Pakisaji', 'Poncokusumo', 'Pujon', 'Singosari', 'Sumbermanjing Wetan',
    'Sumberpucung', 'Tajinan', 'Tirtoyudo', 'Tumpang', 'Turen', 'Wagir', 'Wajak',
    'Wonosari', 'Blimbing (Kota)', 'Kedungkandang (Kota)', 'Klojen (Kota)',
    'Lowokwaru (Kota)', 'Sukun (Kota)'
  ],
  Surabaya: [
    'Asemrowo', 'Benowo', 'Bubutan', 'Bulak', 'Dukuh Pakis', 'Gayungan', 'Genteng',
    'Gubeng', 'Gunung Anyar', 'Jambangan', 'Karang Pilang', 'Kenjeran', 'Krembangan',
    'Lakarsantri', 'Mulyorejo', 'Pabean Cantian', 'Pakal', 'Rungkut', 'Sambikerep',
    'Sawahan', 'Semampir', 'Simokerto', 'Sukolilo', 'Sukomanunggal', 'Tambaksari',
    'Tandes', 'Tegalsari', 'Tenggilis Mejoyo', 'Wiyung', 'Wonocolo', 'Wonokromo'
  ],
  Gresik: [
    'Balongpanggang', 'Benjeng', 'Bungah', 'Cerme', 'Driyorejo', 'Duduksampeyan',
    'Dukun', 'Gresik', 'Kebomas', 'Kedamean', 'Manyar', 'Menganti', 'Panceng',
    'Sangkapura', 'Sidayu', 'Tambak', 'Ujungpangkah', 'Wringinanom'
  ]
};

export const APPLY_INFO_SOURCES = [
  'Threads',
  'Instagram',
  'Facebook',
  'Saluran Whatsapp',
  'Lainnya'
];

export const FORM_INFO_SOURCES = [
  'Jobstreet',
  'Glints',
  'Threads',
  'Instagram',
  'Facebook',
  'Saluran Whatsapp',
  'Lainnya'
];

export const QUESTION_TYPES = [
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'radio', label: 'Single Choice' },
  { value: 'checkbox', label: 'Multiple Choice' },
  { value: 'text', label: 'Short Text' },
  { value: 'textarea', label: 'Long Text' },
  { value: 'number', label: 'Number' }
];

export const HR_WHATSAPP_NUMBER = '628133193313';

const VALID_QUESTION_TYPES = new Set(QUESTION_TYPES.map(item => item.value));

const VALID_SHOW_OPERATORS = new Set(['equals', 'not_equals', 'includes']);

function normalizeShowWhen(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const questionId = String(raw.questionId || '').trim();
  if (!questionId) return null;
  const operator = VALID_SHOW_OPERATORS.has(raw.operator) ? raw.operator : 'equals';
  const value = String(raw.value ?? '').trim();
  if (!value) return null;
  return { questionId, operator, value };
}

const VALID_OPTION_OUTCOMES = new Set(['pass', 'review', 'fail']);

export function shuffleQuestionOptions(options = [], rng = Math.random) {
  const copy = Array.isArray(options) ? options.slice() : [];
  for (let i = copy.length - 1; i > 0; i--) {
    const r = typeof rng === 'function' ? Number(rng()) : Math.random();
    const safeR = Number.isFinite(r) && r >= 0 && r < 1 ? r : 0;
    const j = Math.floor(safeR * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function makeQuestion(id, label, type, extra = {}) {
  const rawMax = extra.maxScore;
  const maxScore = type === 'checkbox' && rawMax !== '' && rawMax !== null && rawMax !== undefined && Number.isFinite(Number(rawMax)) && Number(rawMax) > 0
    ? Math.round(Number(rawMax) * 100) / 100
    : null;
  return {
    id,
    label,
    type,
    required: extra.required !== false,
    placeholder: extra.placeholder || '',
    filledScore: Number.isFinite(Number(extra.filledScore)) ? Number(extra.filledScore) : 0,
    maxScore,
    shuffleOptions: extra.shuffleOptions !== undefined ? Boolean(extra.shuffleOptions) : (type === 'dropdown'),
    options: Array.isArray(extra.options) ? extra.options : [],
    showWhen: normalizeShowWhen(extra.showWhen)
  };
}

export const RECOMMENDATION_THRESHOLD = 60;

export const DEFAULT_RECRUITMENT_SCORING_CONFIG = {
  defaultMinScore: RECOMMENDATION_THRESHOLD,
  scoringMode: 'percentage', // 'percentage' | 'points'
  requireQualificationForWa: true,
  nonQualifiedMessage: 'Data Anda telah tersimpan di database HR untuk dipertimbangkan sesuai kebutuhan perusahaan.'
};

export function normalizeRecruitmentScoringConfig(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const mode = src.scoringMode === 'points' ? 'points' : 'percentage';
  const rawMin = Number(src.defaultMinScore);
  const defaultMinScore = Number.isFinite(rawMin)
    ? Math.max(0, mode === 'percentage' ? Math.min(100, rawMin) : rawMin)
    : RECOMMENDATION_THRESHOLD;
  return {
    defaultMinScore: Math.round(defaultMinScore * 100) / 100,
    scoringMode: mode,
    requireQualificationForWa: src.requireQualificationForWa !== false,
    nonQualifiedMessage: String(src.nonQualifiedMessage || '').trim() || DEFAULT_RECRUITMENT_SCORING_CONFIG.nonQualifiedMessage
  };
}

export function buildApplicationPdfTitle(record = {}) {
  const app = (record && typeof record.application_data === 'object' && record.application_data) || {};
  const rawName = String(record?.full_name || app.nama || '').trim();
  const rawPos = String(record?.position || app.posisi || '').trim();
  const clean = s => s.replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const name = clean(rawName);
  const pos = clean(rawPos);
  if (name && pos) return `${name} - ${pos}`;
  return name || pos || 'Formulir Lamaran Kerja';
}

export const DEFAULT_PRIMARY_DISTRICTS = ['Pasuruan - Purwosari', 'Pasuruan - Purwodadi', 'Pasuruan - Sukorejo', 'Pasuruan - Pandaan', 'Pasuruan - Prigen'];

export const DEFAULT_VACANCIES = [
  {
    id: 'spray',
    name: 'Spray',
    active: true,
    primaryDistricts: [...DEFAULT_PRIMARY_DISTRICTS],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area selain lokasi utama',
    otherLocationScore: 10,
    questions: [
      makeQuestion('sprayType', 'Pernah nyepray apa?', 'dropdown', {
        options: [
          { label: 'Kayu', score: 35 },
          { label: 'Besi', score: 20 }
        ]
      }),
      makeQuestion('company', 'Pengalamannya di mana?', 'text', {
        placeholder: 'Nama perusahaan / tempat kerja',
        filledScore: 0
      }),
      makeQuestion('duration', 'Berapa lama pengalaman?', 'dropdown', {
        options: [
          { label: 'Lebih dari 6 bulan', score: 35 },
          { label: 'Kurang dari 6 bulan', score: 15 }
        ]
      }),
      makeQuestion('explanation', 'Jelaskan pekerjaanmu ketika nyepray', 'textarea', {
        placeholder: 'Jenis material, proses, alat, dan pekerjaan yang biasa dilakukan',
        filledScore: 10
      })
    ]
  },
  {
    id: 'las',
    name: 'Las',
    active: true,
    primaryDistricts: [...DEFAULT_PRIMARY_DISTRICTS],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area selain lokasi utama',
    otherLocationScore: 10,
    questions: [
      makeQuestion('weldingType', 'Pernah menggunakan las apa?', 'dropdown', {
        options: [
          { label: 'SMAW', score: 20 },
          { label: 'GMAW', score: 35 },
          { label: 'GTAW', score: 35 }
        ]
      }),
      makeQuestion('company', 'Pengalamannya di mana?', 'text', {
        placeholder: 'Nama perusahaan / tempat kerja',
        filledScore: 0
      }),
      makeQuestion('duration', 'Berapa lama pengalaman?', 'dropdown', {
        options: [
          { label: 'Lebih dari 6 bulan', score: 35 },
          { label: 'Kurang dari 6 bulan', score: 15 }
        ]
      }),
      makeQuestion('explanation', 'Jelaskan pengalaman pengelasan', 'textarea', {
        placeholder: 'Material dan pekerjaan yang pernah dikerjakan',
        filledScore: 10
      })
    ]
  },
  {
    id: 'cnc',
    name: 'CNC',
    active: true,
    primaryDistricts: [...DEFAULT_PRIMARY_DISTRICTS],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area selain lokasi utama',
    otherLocationScore: 10,
    questions: [
      makeQuestion('cncMachine', 'Pernah mengoperasikan mesin CNC apa?', 'text', {
        placeholder: 'Jenis / merek / tipe mesin',
        filledScore: 25
      }),
      makeQuestion('company', 'Pengalamannya di mana?', 'text', {
        placeholder: 'Nama perusahaan / tempat kerja',
        filledScore: 0
      }),
      makeQuestion('duration', 'Berapa lama pengalaman?', 'dropdown', {
        options: [
          { label: 'Lebih dari 6 bulan', score: 45 },
          { label: 'Kurang dari 6 bulan', score: 15 }
        ]
      }),
      makeQuestion('explanation', 'Jelaskan pekerjaan CNC yang dikuasai', 'textarea', {
        placeholder: 'Mesin, setting, program, dan proses yang dikerjakan',
        filledScore: 10
      })
    ]
  },
  {
    id: 'spindel-kayu',
    name: 'Spindel Kayu',
    active: true,
    primaryDistricts: [...DEFAULT_PRIMARY_DISTRICTS],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area selain lokasi utama',
    otherLocationScore: 10,
    questions: [
      makeQuestion('spindleOperate', 'Pernah mengoperasikan & menyeting mesin spindel kayu?', 'dropdown', {
        options: [
          { label: 'Ya', score: 40 },
          { label: 'Tidak', score: 0 }
        ]
      }),
      makeQuestion('company', 'Pengalamannya di mana?', 'text', {
        placeholder: 'Nama perusahaan / tempat kerja',
        filledScore: 0
      }),
      makeQuestion('duration', 'Berapa lama pengalaman?', 'dropdown', {
        options: [
          { label: 'Lebih dari 6 bulan', score: 30 },
          { label: 'Kurang dari 6 bulan', score: 10 }
        ]
      }),
      makeQuestion('explanation', 'Jelaskan bagaimana pekerjaan spindel dilakukan', 'textarea', {
        placeholder: 'Pengoperasian, setting, jenis produk, dan proses kerja',
        filledScore: 10
      })
    ]
  },
  {
    id: 'maintenance',
    name: 'Maintenance',
    active: true,
    primaryDistricts: [...DEFAULT_PRIMARY_DISTRICTS],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area selain lokasi utama',
    otherLocationScore: 10,
    questions: [
      makeQuestion('maintenanceSkill', 'Bidang maintenance yang dikuasai?', 'checkbox', {
        options: [
          { label: 'Listrik', score: 10 },
          { label: 'Perbaikan Mesin', score: 10 },
          { label: 'AC', score: 10 },
          { label: 'Las', score: 10 }
        ]
      }),
      makeQuestion('woodIndustry', 'Punya pengalaman maintenance di pabrik kayu / mebel / furniture?', 'dropdown', {
        options: [
          { label: 'Ya', score: 20 },
          { label: 'Tidak', score: 0 }
        ]
      }),
      makeQuestion('company', 'Pengalamannya di mana?', 'text', {
        placeholder: 'Nama perusahaan / tempat kerja',
        filledScore: 0
      }),
      makeQuestion('duration', 'Berapa lama pengalaman?', 'dropdown', {
        options: [
          { label: 'Lebih dari 1 tahun', score: 15 },
          { label: 'Kurang dari 1 tahun', score: 5 }
        ]
      }),
      makeQuestion('explanation', 'Jelaskan pekerjaan maintenance yang dikuasai', 'textarea', {
        placeholder: 'Mesin/peralatan yang ditangani dan jenis perbaikannya',
        filledScore: 5
      })
    ]
  },
  {
    id: 'op-produksi',
    name: 'OP. Produksi',
    active: true,
    primaryDistricts: [...DEFAULT_PRIMARY_DISTRICTS],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area selain lokasi utama',
    otherLocationScore: 10,
    questions: [
      makeQuestion('companyType', 'Jenis perusahaan tempat bekerja?', 'dropdown', {
        options: [
          { label: 'Mebel / Kayu / Furniture', score: 35 },
          { label: 'Perusahaan lain bukan Mebel / Kayu / Furniture', score: 15 }
        ]
      }),
      makeQuestion('company', 'Pengalaman di perusahaan mana?', 'text', {
        placeholder: 'Nama perusahaan / tempat kerja',
        filledScore: 0
      }),
      makeQuestion('duration', 'Berapa lama pengalaman?', 'dropdown', {
        options: [
          { label: 'Lebih dari 6 bulan', score: 35 },
          { label: 'Kurang dari 6 bulan', score: 15 }
        ]
      }),
      makeQuestion('explanation', 'Jelaskan pengalaman pekerjaan produksi', 'textarea', {
        placeholder: 'Bagian produksi, mesin, target, atau proses yang dikerjakan',
        filledScore: 10
      })
    ]
  },
  {
    id: 'staff-ppc-lapangan-traffic',
    name: 'Staff PPC Lapangan / Traffic',
    active: true,
    allCities: true,
    primaryDistricts: [],
    primaryLocationScore: 0,
    otherLocationLabel: 'Semua Kota',
    otherLocationScore: 0,
    questions: [
      makeQuestion('ppc_lap_wood_exp', 'Apakah Anda pernah bekerja di industri furniture / wood working / mebel / perkayuan ?', 'radio', {
        shuffleOptions: false,
        options: [
          { label: 'Ya', score: 0 },
          { label: 'Tidak', score: 0, skipToUpload: true }
        ]
      }),
      makeQuestion('ppc_lap_wood_dur', 'Berapa lama pengalaman kerja Anda di industri furniture / wood working / mebel / perkayuan?', 'dropdown', {
        showWhen: { questionId: 'ppc_lap_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: '< 1 tahun', score: 4 },
          { label: '1-2 tahun', score: 8 },
          { label: '3-4 tahun', score: 12 },
          { label: '5 tahun atau lebih', score: 15 }
        ]
      }),
      makeQuestion('ppc_lap_ppc_dur', 'Berapa lama pengalaman Anda di PPC, Production Planning, Production Control, atau Production Traffic?', 'dropdown', {
        showWhen: { questionId: 'ppc_lap_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: '< 1 tahun', score: 5 },
          { label: '1-2 tahun', score: 12 },
          { label: '3-5 tahun', score: 17 },
          { label: 'Lebih dari 5 tahun', score: 20 }
        ]
      }),
      makeQuestion('ppc_lap_daily_plan', 'Apa pengalaman Anda mengubah jadwal mingguan/bulanan menjadi rencana produksi harian?', 'dropdown', {
        showWhen: { questionId: 'ppc_lap_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Membantu penyusunan', score: 5 },
          { label: 'Menyusun rencana harian secara mandiri', score: 10 },
          { label: 'Menyusun dan menyesuaikan rencana berdasarkan kapasitas/prioritas', score: 15 }
        ]
      }),
      makeQuestion('ppc_lap_monitor', 'Seberapa sering Anda memantau progres pekerjaan secara langsung di area produksi?', 'dropdown', {
        showWhen: { questionId: 'ppc_lap_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Tidak pernah', score: 0 },
          { label: 'Sesekali', score: 5 },
          { label: 'Setiap hari pada area tertentu', score: 10 },
          { label: 'Setiap hari lintas proses dan mencatat realisasi', score: 15 }
        ]
      }),
      makeQuestion('ppc_lap_delay_action', 'Jika realisasi produksi tertinggal dari rencana harian, tindakan apa yang biasanya Anda lakukan?', 'dropdown', {
        showWhen: { questionId: 'ppc_lap_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Menunggu instruksi perbaikan yang benar', score: 0 },
          { label: 'Melaporkan keterlambatan kepada atasan', score: 5 },
          { label: 'Mengidentifikasi penyebab dan berkoordinasi dengan bagian terkait', score: 10 },
          { label: 'Menganalisis dampak, menyusun prioritas tindak lanjut, koordinasi, dan memperbarui rencana', score: 15 }
        ]
      }),
      makeQuestion('ppc_lap_system', 'Sistem apa yang pernah Anda gunakan untuk memperbarui status dan laporan produksi?', 'dropdown', {
        showWhen: { questionId: 'ppc_lap_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Catatan manual + Excel', score: 2 },
          { label: 'Spreadsheet terstruktur', score: 5 },
          { label: 'ERP/MRP atau sistem produksi', score: 10 }
        ]
      }),
      makeQuestion('ppc_lap_case', 'Ceritakan satu contoh ketika realisasi produksi tidak sesuai jadwal: apa penyebabnya, siapa yang Anda koordinasikan, dan apa tindak lanjut Anda?', 'textarea', {
        showWhen: { questionId: 'ppc_lap_wood_exp', operator: 'equals', value: 'Ya' },
        filledScore: 0
      })
    ]
  },
  {
    id: 'staff-accounting',
    name: 'Staff Accounting',
    active: true,
    allCities: true,
    primaryDistricts: [],
    primaryLocationScore: 0,
    otherLocationLabel: 'Semua Kota',
    otherLocationScore: 0,
    questions: [
      makeQuestion('acc_exp_dur', 'Berapa lama pengalaman Anda di bidang Accounting dan/atau Tax?', 'dropdown', {
        options: [
          { label: '0-1 Tahun', score: 5 },
          { label: '2-3 tahun', score: 8 },
          { label: '3 tahun', score: 10 },
          { label: '4-5 tahun', score: 13 },
          { label: '6 tahun atau lebih', score: 15 }
        ]
      }),
      makeQuestion('acc_fin_report', 'Apa pengalaman Anda dalam penyusunan laporan keuangan?', 'dropdown', {
        options: [
          { label: 'Pencatatan jurnal/input transaksi', score: 4 },
          { label: 'Membantu closing bulanan', score: 10 },
          { label: 'Menyusun laporan dan rekonsiliasi', score: 15 },
          { label: 'Menyusun laporan bulanan secara mandiri serta melakukan analisis', score: 20 }
        ]
      }),
      makeQuestion('acc_ppn', 'Apa pengalaman Anda dalam menyiapkan SPT Masa PPN dan rekonsiliasi data e-Faktur?', 'dropdown', {
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Membantu pengumpulan dokumen/data', score: 5 },
          { label: 'Menyiapkan dan merekonsiliasi e-Faktur/SPT', score: 10 },
          { label: 'Menyiapkan, memeriksa, dan melaporkan secara mandiri', score: 15 }
        ]
      }),
      makeQuestion('acc_pph23', 'Apa pengalaman Anda terkait PPh Pasal 23, e-Bupot, dan SPT Masa PPh Unifikasi?', 'dropdown', {
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Memahami teori', score: 4 },
          { label: 'Menyiapkan data/bukti potong dengan supervisi', score: 9 },
          { label: 'Membuat, memeriksa, merekonsiliasi, dan melaporkan secara mandiri', score: 15 }
        ]
      }),
      makeQuestion('acc_inventory', 'Apa pengalaman Anda menyusun atau merekonsiliasi laporan mutasi persediaan fiskal?', 'dropdown', {
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Input data persediaan', score: 4 },
          { label: 'Merekonsiliasi mutasi fisik dan catatan akuntansi', score: 10 },
          { label: 'Menyusun mutasi persediaan fiskal dan menjelaskan selisihnya', score: 15 }
        ]
      }),
      makeQuestion('acc_coretax', 'Sejauh mana pengalaman Anda menggunakan Coretax DJP?', 'dropdown', {
        options: [
          { label: 'Belum pernah menggunakan', score: 0 },
          { label: 'Pernah mengikuti pelatihan/mempelajari panduan', score: 4 },
          { label: 'Mengakses dan mengelola data/kewajiban pajak', score: 8 },
          { label: 'Menyiapkan serta memproses dokumen/perpajakan melalui Coretax', score: 15 }
        ]
      }),
      makeQuestion('acc_system', 'Sistem dan prosedur apa yang pernah Anda gunakan untuk pencatatan serta rekonsiliasi akuntansi?', 'dropdown', {
        options: [
          { label: 'Excel / spreadsheet', score: 2 },
          { label: 'Software akuntansi dan prosedur rekonsiliasi', score: 5 }
        ]
      }),
      makeQuestion('acc_case', 'Ceritakan pengalaman Anda menyiapkan SPT Masa PPN atau PPh Pasal 23 melalui Coretax/e-Bupot, termasuk bagian pekerjaan yang Anda tangani dan proses rekonsiliasinya.', 'textarea', {
        filledScore: 0
      })
    ]
  },
  {
    id: 'kepala-bagian-produksi-area-cpp',
    name: 'Kepala Bagian Produksi - Area CPP',
    active: true,
    allCities: true,
    primaryDistricts: [],
    primaryLocationScore: 0,
    otherLocationLabel: 'Semua Kota',
    otherLocationScore: 0,
    questions: [
      makeQuestion('cpp_wood_exp', 'Apakah Anda pernah bekerja di industri furniture / wood working / mebel / perkayuan ?', 'radio', {
        shuffleOptions: false,
        options: [
          { label: 'Ya', score: 0 },
          { label: 'Tidak', score: 0, skipToUpload: true }
        ]
      }),
      makeQuestion('cpp_wood_dur', 'Berapa lama pengalaman Anda bekerja di bagian produksi industri furniture / wood working / mebel / perkayuan?', 'dropdown', {
        showWhen: { questionId: 'cpp_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: '< 1 tahun', score: 6 },
          { label: '1-2 tahun', score: 12 },
          { label: '3-4 tahun', score: 17 },
          { label: '5 tahun atau lebih', score: 20 }
        ]
      }),
      makeQuestion('cpp_highest_role', 'Posisi tertinggi yang pernah Anda jalankan di area produksi?', 'dropdown', {
        showWhen: { questionId: 'cpp_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Operator', score: 5 },
          { label: 'Staff', score: 8 },
          { label: 'Foreman', score: 12 },
          { label: 'Supervisor / Kabag', score: 15 },
          { label: 'Manager', score: 15 }
        ]
      }),
      makeQuestion('cpp_schedule', 'Pengalaman Anda dalam menyusun jadwal dan target produksi?', 'dropdown', {
        showWhen: { questionId: 'cpp_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Membantu menyusun jadwal', score: 5 },
          { label: 'Menyusun target harian secara mandiri', score: 10 },
          { label: 'Menyusun jadwal dan target harian-mingguan-bulanan', score: 15 }
        ]
      }),
      makeQuestion('cpp_perbahanan', 'Seberapa jauh Anda memahami alur kerja bertahap di area Perbahanan?', 'dropdown', {
        showWhen: { questionId: 'cpp_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum memahami', score: 0 },
          { label: 'Pernah membantu', score: 5 },
          { label: 'Memahami urutan proses dan titik kontrol', score: 10 },
          { label: 'Mampu mengatur serta memonitor alur dan prioritas proses', score: 15 }
        ]
      }),
      makeQuestion('cpp_drawing', 'Seberapa mampu Anda membaca gambar kerja, ukuran, dimensi, dan spesifikasi produk?', 'dropdown', {
        showWhen: { questionId: 'cpp_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum mampu', score: 0 },
          { label: 'Memahami sebagian dengan arahan', score: 5 },
          { label: 'Dapat membaca dan mengukur secara mandiri', score: 10 },
          { label: 'Dapat memeriksa kesesuaian serta mengidentifikasi deviasi', score: 15 }
        ]
      }),
      makeQuestion('cpp_leadership', 'Bagaimana pengalaman Anda mengatur pembagian kerja, memantau output, dan menyelesaikan kendala harian?', 'dropdown', {
        showWhen: { questionId: 'cpp_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Membantu koordinasi', score: 4 },
          { label: 'Mengatur pekerjaan dan memantau output harian', score: 7 },
          { label: 'Memimpin koordinasi dan penyelesaian kendala lintas fungsi', score: 10 }
        ]
      }),
      makeQuestion('cpp_case', 'Ceritakan satu contoh area/proses produksi furniture yang pernah Anda awasi, target yang harus dicapai, kendala yang muncul, dan tindakan Anda.', 'textarea', {
        showWhen: { questionId: 'cpp_wood_exp', operator: 'equals', value: 'Ya' },
        filledScore: 0
      })
    ]
  },
  {
    id: 'staff-industrial-engineer',
    name: 'Staff Industrial Engineer',
    active: true,
    allCities: true,
    primaryDistricts: [],
    primaryLocationScore: 0,
    otherLocationLabel: 'Semua Kota',
    otherLocationScore: 0,
    questions: [
      makeQuestion('ie_staff_edu', 'Apa pendidikan terakhir dan bidang studi Anda?', 'dropdown', {
        options: [
          { label: 'D3/S1 Teknik Industri', score: 0, outcome: 'pass' },
          { label: 'D3/S1 Teknik terkait', score: 0, outcome: 'review' },
          { label: 'Di luar bidang Teknik / di bawah D3', score: 0, outcome: 'fail' }
        ]
      }),
      makeQuestion('ie_staff_dur', 'Berapa lama pengalaman Anda di Industrial Engineering, process improvement, atau pekerjaan teknis manufaktur?', 'dropdown', {
        options: [
          { label: 'Belum ada pengalaman', score: 7 },
          { label: '1-2 tahun', score: 7 },
          { label: '3 tahun atau lebih', score: 10 }
        ]
      }),
      makeQuestion('ie_staff_methods', 'Apa pengalaman Anda dalam time study, work measurement, motion study, atau penentuan standard time?', 'checkbox', {
        maxScore: 20,
        options: [
          { label: 'Time study', score: 5 },
          { label: 'Work measurement', score: 5 },
          { label: 'Motion study', score: 5 },
          { label: 'Standard time calculation', score: 5 }
        ]
      }),
      makeQuestion('ie_staff_cycle', 'Bagaimana kemampuan Anda mengukur cycle time dan mengolah data proses produksi?', 'dropdown', {
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Membantu pencatatan', score: 5 },
          { label: 'Mencatat dan memvalidasi data secara mandiri', score: 10 },
          { label: 'Menganalisis variasi serta mengidentifikasi bottleneck', score: 15 }
        ]
      }),
      makeQuestion('ie_staff_line_bal', 'Apa pengalaman Anda dalam line balancing, capacity calculation, atau manpower calculation?', 'dropdown', {
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Memahami konsep', score: 5 },
          { label: 'Membantu perhitungan', score: 10 },
          { label: 'Melakukan perhitungan dan memberikan rekomendasi', score: 15 }
        ]
      }),
      makeQuestion('ie_staff_drawing', 'Seberapa mampu Anda membaca gambar kerja, dimensi, layout, dan spesifikasi teknis?', 'dropdown', {
        options: [
          { label: 'Belum mampu', score: 0 },
          { label: 'Memahami dasar', score: 3 },
          { label: 'Dapat membaca dimensi dan layout', score: 7 },
          { label: 'Dapat membandingkan gambar/spesifikasi dengan kondisi aktual', score: 10 }
        ]
      }),
      makeQuestion('ie_staff_excel', 'Bagaimana kemampuan Excel Anda untuk analisis data produksi?', 'dropdown', {
        options: [
          { label: 'Input data dasar', score: 2 },
          { label: 'Rumus dasar dan filter', score: 6 },
          { label: 'Lookup, SUMIFS, dan PivotTable', score: 11 },
          { label: 'Membuat analisis/laporan terstruktur dan pemeriksaan data', score: 15 }
        ]
      }),
      makeQuestion('ie_staff_floor', 'Seberapa siap Anda melakukan observasi, pengukuran, dan validasi data langsung di area produksi?', 'dropdown', {
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Pernah membantu', score: 4 },
          { label: 'Rutin mengambil dan melaporkan data', score: 7 },
          { label: 'Mengambil, memvalidasi, dan menindaklanjuti hasil pengukuran', score: 10 }
        ]
      }),
      makeQuestion('ie_staff_case', 'Ceritakan contoh pengukuran cycle time/time study yang pernah Anda lakukan, data yang dikumpulkan, dan bagaimana hasilnya digunakan.', 'textarea', {
        filledScore: 0
      })
    ]
  },
  {
    id: 'industrial-engineer-supervisor',
    name: 'Industrial Engineer Supervisor',
    active: true,
    allCities: true,
    primaryDistricts: [],
    primaryLocationScore: 0,
    otherLocationLabel: 'Semua Kota',
    otherLocationScore: 0,
    questions: [
      makeQuestion('ie_spv_wood_exp', 'Apakah Anda memiliki pengalaman Industrial Engineering di industri furniture / wood working / mebel / perkayuan ??', 'radio', {
        shuffleOptions: false,
        options: [
          { label: 'Ya', score: 0 },
          { label: 'Tidak', score: 0, skipToUpload: true }
        ]
      }),
      makeQuestion('ie_spv_wood_dur', 'Berapa lama pengalaman Anda secara khusus di bidang Industrial Engineering pada industri furniture / wood working / mebel / perkayuan ??', 'dropdown', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'dibawah 5 tahun', score: 13 },
          { label: '5 tahun', score: 15 },
          { label: '6-7 tahun', score: 18 },
          { label: '8 tahun atau lebih', score: 20 }
        ]
      }),
      makeQuestion('ie_spv_lead', 'Pengalaman tertinggi Anda dalam memimpin tim atau proyek improvement?', 'dropdown', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah memimpin', score: 0 },
          { label: 'Menjadi anggota/koordinator tugas', score: 5 },
          { label: 'Memimpin proyek improvement', score: 10 },
          { label: 'Mengawasi tim IE atau beberapa proyek', score: 15 }
        ]
      }),
      makeQuestion('ie_spv_methods', 'Metode mana yang pernah Anda terapkan secara langsung?', 'checkbox', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        maxScore: 24,
        options: [
          { label: 'Time study', score: 4 },
          { label: 'Work measurement', score: 4 },
          { label: 'Motion study', score: 4 },
          { label: 'Standard time calculation', score: 4 },
          { label: 'Work sampling', score: 4 },
          { label: 'Line balancing', score: 4 },
          { label: 'Method engineering / MOST / MTM', score: 4 },
          { label: 'Value Stream Mapping (VSM)', score: 4 }
        ]
      }),
      makeQuestion('ie_spv_line_bal', 'Bagaimana pengalaman Anda melakukan line balancing, capacity planning, atau analisis kebutuhan manpower?', 'dropdown', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Memahami konsep', score: 5 },
          { label: 'Pernah melakukan analisis pada satu proses/line', score: 10 },
          { label: 'Melakukan analisis dan evaluasi berkala pada beberapa proses/line', score: 15 }
        ]
      }),
      makeQuestion('ie_spv_layout', 'Apa pengalaman Anda dalam evaluasi atau perbaikan layout mesin, workstation, dan material flow?', 'dropdown', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Membantu pengumpulan data', score: 5 },
          { label: 'Terlibat dalam perubahan layout/aliran', score: 10 },
          { label: 'Merancang, mengimplementasikan, dan mengukur dampak perubahan', score: 15 }
        ]
      }),
      makeQuestion('ie_spv_kpi', 'Seberapa jauh Anda menggunakan data untuk menganalisis produktivitas dan efisiensi?', 'dropdown', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Hanya input data', score: 2 },
          { label: 'Membuat laporan dasar', score: 4 },
          { label: 'Menganalisis cycle time, output, efisiensi, dan bottleneck', score: 7 },
          { label: 'Membangun review KPI dan rekomendasi improvement berbasis data', score: 10 }
        ]
      }),
      makeQuestion('ie_spv_lean', 'Apa tingkat pengalaman Anda dalam Lean Manufacturing, 5S, Kaizen, atau Six Sigma?', 'dropdown', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum mengenal', score: 0 },
          { label: 'Memahami teori/pelatihan', score: 2 },
          { label: 'Pernah berpartisipasi dalam implementasi', score: 5 },
          { label: 'Memimpin implementasi dan mengukur hasil', score: 10 }
        ]
      }),
      makeQuestion('ie_spv_case', 'Ceritakan satu proyek improvement Industrial Engineering yang Anda pimpin: kondisi awal, analisis/metode, tindakan, dan hasil kuantitatif sebelum-sesudah.', 'textarea', {
        showWhen: { questionId: 'ie_spv_wood_exp', operator: 'equals', value: 'Ya' },
        filledScore: 0
      })
    ]
  },
  {
    id: 'admin-ppc',
    name: 'Admin PPC',
    active: true,
    allCities: true,
    primaryDistricts: [],
    primaryLocationScore: 0,
    otherLocationLabel: 'Semua Kota',
    otherLocationScore: 0,
    questions: [
      makeQuestion('adm_ppc_exp', 'Apakah Anda memiliki pengalaman kerja PPIC/Production Planning/Production Control?', 'radio', {
        shuffleOptions: false,
        options: [
          { label: 'Ya', score: 0 },
          { label: 'Tidak', score: 0, skipToUpload: true }
        ]
      }),
      makeQuestion('adm_ppc_dur', 'Berapa lama pengalaman Anda bekerja di PPIC/Production Planning/Production Control?', 'dropdown', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: '2-3 tahun', score: 12 },
          { label: '4-5 tahun', score: 16 },
          { label: '6 tahun atau lebih', score: 20 }
        ]
      }),
      makeQuestion('adm_ppc_docs', 'Jenis dokumen apa saja yang pernah Anda kelola?', 'checkbox', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        maxScore: 30,
        options: [
          { label: 'Spesifikasi item', score: 5 },
          { label: 'Gambar kerja/dokumen teknis', score: 5 },
          { label: 'Work order/BOM/routing', score: 4 },
          { label: 'Dokumen pekerjaan subcon', score: 4 },
          { label: 'Kontrol revisi/approval', score: 2 },
          { label: 'Jadwal / rencana produksi (MPS/SPP)', score: 4 },
          { label: 'Material request / kartu stok WIP', score: 3 },
          { label: 'Laporan realisasi produksi harian', score: 3 },
          { label: 'Purchase request / kedatangan material', score: 3 }
        ]
      }),
      makeQuestion('adm_ppc_archive', 'Bagaimana Anda mengendalikan arsip dan revisi dokumen spesifikasi?', 'dropdown', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Menyimpan file tanpa indeks', score: 2 },
          { label: 'Mengelompokkan berdasarkan nama/jenis', score: 5 },
          { label: 'Mencatat nomor, tanggal, dan versi dokumen', score: 10 },
          { label: 'Memastikan versi aktif, riwayat revisi, dan kemudahan penelusuran', score: 15 }
        ]
      }),
      makeQuestion('adm_ppc_subcon', 'Bagaimana pengalaman Anda menindaklanjuti dokumen pekerjaan yang dikerjakan subcontractor?', 'dropdown', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Mengirim pengingat', score: 5 },
          { label: 'Memantau kelengkapan dan tenggat dokumen', score: 10 },
          { label: 'Menindaklanjuti kekurangan/revisi sampai dokumen lengkap dan diterima PIC', score: 15 }
        ]
      }),
      makeQuestion('adm_ppc_excel', 'Bagaimana kemampuan Excel Anda untuk membuat daftar kontrol dan status dokumen?', 'dropdown', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Input data dasar', score: 3 },
          { label: 'Sort/filter dan rumus dasar', score: 7 },
          { label: 'Lookup, SUMIFS, validasi, dan PivotTable', score: 12 },
          { label: 'Membuat tracker terstruktur dengan status dan due date', score: 15 }
        ]
      }),
      makeQuestion('adm_ppc_erp', 'Apakah Anda pernah menggunakan ERP/MRP atau sistem pengelolaan dokumen?', 'dropdown', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Belum pernah', score: 0 },
          { label: 'Input data', score: 3 },
          { label: 'Menggunakan modul PPIC/inventory/dokumen', score: 7 },
          { label: 'Memantau status dan riwayat dokumen melalui sistem', score: 10 }
        ]
      }),
      makeQuestion('adm_ppc_rev_action', 'Jika Anda menerima dua file spesifikasi item dengan nomor sama tetapi revisi berbeda, apa tindakan yang paling tepat?', 'dropdown', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        options: [
          { label: 'Menggunakan file yang paling baru diterima tanpa verifikasi', score: 0 },
          { label: 'Menanyakan kepada rekan kerja secara informal', score: 2 },
          { label: 'Memverifikasi revisi yang disetujui, mencatat perubahan, mengarsipkan versi lama, dan menginformasikan PIC', score: 5 }
        ]
      }),
      makeQuestion('adm_ppc_case', 'Ceritakan contoh ketika Anda mengendalikan revisi dokumen spesifikasi atau menindaklanjuti dokumen subcontractor sampai lengkap.', 'textarea', {
        showWhen: { questionId: 'adm_ppc_exp', operator: 'equals', value: 'Ya' },
        filledScore: 0
      })
    ]
  }
];

export function slugifyKey(value = '', fallback = 'item') {
  const slug = String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || fallback;
}

export function toNumberScore(value, fallback = 0) {
  if (value === '' || value === null || value === undefined) return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : fallback;
}

export function normalizeQuestion(raw = {}, index = 0) {
  const label = String(raw.label || '').trim();
  const type = VALID_QUESTION_TYPES.has(raw.type) ? raw.type : 'text';
  const id = String(raw.id || '').trim() || slugifyKey(label, `pertanyaan_${index + 1}`);
  const hasOptions = type === 'dropdown' || type === 'radio' || type === 'checkbox';
  const options = hasOptions
    ? (Array.isArray(raw.options) ? raw.options : [])
        .map(opt => {
          if (typeof opt === 'string') {
            const optLabel = opt.trim();
            return optLabel ? { label: optLabel, score: 0 } : null;
          }
          const optLabel = String(opt?.label || '').trim();
          if (!optLabel) return null;
          const cleanOpt = {
            label: optLabel,
            score: toNumberScore(opt?.score, 0)
          };
          const outcome = String(opt?.outcome || '').trim().toLowerCase();
          if (VALID_OPTION_OUTCOMES.has(outcome)) cleanOpt.outcome = outcome;
          if (opt?.skipToUpload) cleanOpt.skipToUpload = true;
          return cleanOpt;
        })
        .filter(Boolean)
    : [];

  const rawMax = raw.maxScore;
  const maxScore = type === 'checkbox' && rawMax !== '' && rawMax !== null && rawMax !== undefined && Number.isFinite(Number(rawMax)) && Number(rawMax) > 0
    ? Math.round(Number(rawMax) * 100) / 100
    : null;
  const shuffleOptions = raw.shuffleOptions !== undefined
    ? Boolean(raw.shuffleOptions)
    : (type === 'dropdown');

  return {
    id,
    label: label || `Pertanyaan ${index + 1}`,
    type,
    required: raw.required !== false,
    placeholder: String(raw.placeholder || '').trim(),
    filledScore: hasOptions ? 0 : toNumberScore(raw.filledScore, 0),
    maxScore,
    shuffleOptions,
    options,
    showWhen: normalizeShowWhen(raw.showWhen)
  };
}

export function normalizeDistrictToken(city, district) {
  const c = String(city || '').trim();
  const d = String(district || '').trim();
  if (!d) return '';
  return c ? `${c} - ${d}` : d;
}

export function normalizeVacancy(raw = {}, index = 0) {
  const name = String(raw.name || raw.position || '').trim();
  const id = String(raw.id || '').trim() || slugifyKey(name, `lowongan_${index + 1}`);
  const primaryDistricts = [...new Set(
    (Array.isArray(raw.primaryDistricts) ? raw.primaryDistricts : [])
      .map(item => String(item || '').trim())
      .filter(Boolean)
  )];
  const questions = (Array.isArray(raw.questions) ? raw.questions : [])
    .map((q, qIndex) => normalizeQuestion(q, qIndex))
    .filter(q => q.label);

  const seenIds = new Set();
  for (let i = 0; i < questions.length; i++) {
    let qid = questions[i].id;
    let suffix = 2;
    while (seenIds.has(qid)) {
      qid = `${questions[i].id}_${suffix++}`;
    }
    questions[i].id = qid;
    seenIds.add(qid);
  }
  for (const q of questions) {
    if (q.showWhen && (q.showWhen.questionId === q.id || !seenIds.has(q.showWhen.questionId))) {
      q.showWhen = null;
    }
  }

  const rawMinScore = raw.minScore;
  const minScore = rawMinScore === '' || rawMinScore === null || rawMinScore === undefined
    ? null
    : (Number.isFinite(Number(rawMinScore)) ? Math.max(0, Math.round(Number(rawMinScore) * 100) / 100) : null);
  const minScoreMode = ['percentage', 'points'].includes(raw.minScoreMode) ? raw.minScoreMode : 'inherit';

  return {
    id,
    name,
    active: raw.active !== false,
    allCities: Boolean(raw.allCities),
    minScore,
    minScoreMode,
    primaryDistricts,
    primaryLocationScore: toNumberScore(raw.primaryLocationScore, 0),
    otherLocationLabel: String(raw.otherLocationLabel || (raw.allCities ? 'Semua Kota' : 'Area selain lokasi utama')).trim() || 'Area selain lokasi utama',
    otherLocationScore: toNumberScore(raw.otherLocationScore, 0),
    questions
  };
}

export function normalizeVacancyList(list = []) {
  const result = [];
  const seenNames = new Set();
  const seenIds = new Set();
  (Array.isArray(list) ? list : []).forEach((item, index) => {
    const normalized = normalizeVacancy(item, index);
    if (!normalized.name) return;
    const nameKey = normalized.name.toLocaleLowerCase('id');
    if (seenNames.has(nameKey)) return;
    seenNames.add(nameKey);
    let id = normalized.id;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${normalized.id}_${suffix++}`;
    }
    normalized.id = id;
    seenIds.add(id);
    result.push(normalized);
  });
  return result;
}

export function extractActivePositionNames(vacancies = []) {
  return normalizeVacancyList(vacancies)
    .filter(item => item.active !== false)
    .map(item => item.name);
}

function findMatchingDefaultVacancy(name) {
  const lower = String(name || '').trim().toLocaleLowerCase('id');
  if (!lower) return null;
  const exact = DEFAULT_VACANCIES.find(v => v.name.toLocaleLowerCase('id') === lower);
  if (exact) return exact;
  if (lower.includes('spray')) return DEFAULT_VACANCIES.find(v => v.id === 'spray');
  if (lower.includes('las')) return DEFAULT_VACANCIES.find(v => v.id === 'las');
  if (lower.includes('cnc')) return DEFAULT_VACANCIES.find(v => v.id === 'cnc');
  if (lower.includes('spindel')) return DEFAULT_VACANCIES.find(v => v.id === 'spindel-kayu');
  if (lower.includes('maintenance')) return DEFAULT_VACANCIES.find(v => v.id === 'maintenance');
  if (lower.includes('admin ppc')) return DEFAULT_VACANCIES.find(v => v.id === 'admin-ppc');
  if (lower.includes('ppc') && (lower.includes('lapangan') || lower.includes('traffic'))) return DEFAULT_VACANCIES.find(v => v.id === 'staff-ppc-lapangan-traffic');
  if (lower.includes('staff accounting') || lower === 'accounting') return DEFAULT_VACANCIES.find(v => v.id === 'staff-accounting');
  if (lower.includes('kepala bagian produksi') || (lower.includes('kabag') && lower.includes('cpp'))) return DEFAULT_VACANCIES.find(v => v.id === 'kepala-bagian-produksi-area-cpp');
  if (lower.includes('industrial engineer') && lower.includes('supervisor')) return DEFAULT_VACANCIES.find(v => v.id === 'industrial-engineer-supervisor');
  if (lower.includes('staff industrial engineer') || lower === 'industrial engineer') return DEFAULT_VACANCIES.find(v => v.id === 'staff-industrial-engineer');
  if (lower.includes('produksi') && !lower.includes('kepala')) return DEFAULT_VACANCIES.find(v => v.id === 'op-produksi');
  return null;
}

export function createStarterVacancy(name = '', index = 0) {
  const template = findMatchingDefaultVacancy(name);
  if (template) {
    return normalizeVacancy({
      ...structuredClone(template),
      id: slugifyKey(name, `lowongan_${index + 1}`),
      name: String(name).trim(),
      active: true
    }, index);
  }
  return normalizeVacancy({
    id: slugifyKey(name, `lowongan_${index + 1}`),
    name: String(name).trim(),
    active: true,
    primaryDistricts: [...DEFAULT_PRIMARY_DISTRICTS],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area selain lokasi utama',
    otherLocationScore: 10,
    questions: [
      makeQuestion('company', 'Pengalamannya di mana?', 'text', {
        placeholder: 'Nama perusahaan / tempat kerja',
        filledScore: 0
      }),
      makeQuestion('duration', 'Berapa lama pengalaman?', 'dropdown', {
        options: [
          { label: 'Lebih dari 6 bulan', score: 60 },
          { label: 'Kurang dari 6 bulan', score: 20 }
        ]
      }),
      makeQuestion('explanation', 'Jelaskan pengalaman kerja yang relevan', 'textarea', {
        placeholder: 'Uraikan tugas, alat, atau keahlian yang dikuasai',
        filledScore: 20
      })
    ]
  }, index);
}

export function mergeVacanciesWithPositions(vacancies = [], positionNames = []) {
  const base = normalizeVacancyList(vacancies);
  const existingByName = new Map(base.map(v => [v.name.toLocaleLowerCase('id'), v]));
  const names = Array.isArray(positionNames)
    ? positionNames.map(x => String(x || '').trim()).filter(Boolean)
    : [];
  if (!names.length) return base;

  const merged = [...base];
  names.forEach((name, idx) => {
    const key = name.toLocaleLowerCase('id');
    if (!existingByName.has(key)) {
      const created = createStarterVacancy(name, merged.length + idx);
      merged.push(created);
      existingByName.set(key, created);
    }
  });
  return merged;
}

function normalizeDistrictCompare(value = '') {
  return String(value || '')
    .trim()
    .toLocaleLowerCase('id')
    .replace(/\s+/g, ' ');
}

export function isPrimaryDistrictMatch(primaryDistricts = [], city = '', district = '') {
  const cleanDistrict = normalizeDistrictCompare(district);
  if (!cleanDistrict) return false;
  const combined = normalizeDistrictCompare(normalizeDistrictToken(city, district));

  return (Array.isArray(primaryDistricts) ? primaryDistricts : []).some(entry => {
    const normEntry = normalizeDistrictCompare(entry);
    if (!normEntry) return false;
    if (normEntry === combined || normEntry === cleanDistrict) return true;
    const parts = normEntry.split(/\s*-\s*/);
    if (parts.length === 2) {
      const [entryCity, entryDistrict] = parts;
      if (city && normalizeDistrictCompare(city) === entryCity && entryDistrict === cleanDistrict) {
        return true;
      }
      if (!city && entryDistrict === cleanDistrict) return true;
    }
    return false;
  });
}

function matchesShowWhenRule(rule, rawAnswer) {
  if (!rule) return true;
  const target = String(rule.value ?? '').trim().toLocaleLowerCase('id');
  if (!target) return true;
  const op = VALID_SHOW_OPERATORS.has(rule.operator) ? rule.operator : 'equals';

  if (Array.isArray(rawAnswer)) {
    const cleanArr = rawAnswer.map(x => String(x ?? '').trim().toLocaleLowerCase('id')).filter(Boolean);
    if (!cleanArr.length) return false;
    if (op === 'not_equals') return !cleanArr.some(v => v === target);
    if (op === 'includes') return cleanArr.some(v => v.includes(target));
    return cleanArr.some(v => v === target);
  }

  const strVal = String(rawAnswer ?? '').trim().toLocaleLowerCase('id');
  if (!strVal) return false;
  if (op === 'not_equals') return strVal !== target;
  if (op === 'includes') return strVal.includes(target);
  return strVal === target;
}

export function isQuestionVisible(question, answers = {}, allQuestions = [], visited = new Set()) {
  if (!question) return false;
  const rule = question.showWhen;
  if (!rule || !rule.questionId) return true;
  if (visited.has(question.id)) return false;

  const nextVisited = new Set(visited);
  nextVisited.add(question.id);

  if (Array.isArray(allQuestions) && allQuestions.length) {
    const parent = allQuestions.find(q => q.id === rule.questionId);
    if (!parent) return false;
    if (!isQuestionVisible(parent, answers, allQuestions, nextVisited)) return false;
  }

  return matchesShowWhenRule(rule, answers?.[rule.questionId]);
}

export function questionMaxPossibleScore(q) {
  if (!q) return 0;
  if (q.type === 'dropdown' || q.type === 'radio') {
    return q.options?.length ? Math.max(...q.options.map(opt => Number(opt.score) || 0), 0) : 0;
  }
  if (q.type === 'checkbox') {
    let sum = 0;
    for (const opt of q.options || []) {
      if (Number(opt.score) > 0) sum += Number(opt.score);
    }
    const cap = Number(q.maxScore);
    return Number.isFinite(cap) && cap > 0 ? Math.min(sum, cap) : sum;
  }
  return Math.max(0, Number(q.filledScore) || 0);
}

function calculateQuestionTreeMaxScore(questions = []) {
  if (!Array.isArray(questions) || !questions.length) return 0;
  const byId = new Map(questions.map(q => [q.id, q]));
  const childrenByParent = new Map();
  const roots = [];

  for (const q of questions) {
    const pid = q.showWhen?.questionId;
    if (pid && byId.has(pid) && pid !== q.id) {
      if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
      childrenByParent.get(pid).push(q);
    } else {
      roots.push(q);
    }
  }

  const evalSubtree = (node, visited = new Set()) => {
    if (!node || visited.has(node.id)) return 0;
    const nextVisited = new Set(visited);
    nextVisited.add(node.id);

    const children = childrenByParent.get(node.id) || [];
    if (!children.length) return questionMaxPossibleScore(node);

    const isSingleChoice = node.type === 'dropdown' || node.type === 'radio';
    const hasMutuallyExclusiveEquals = isSingleChoice && children.some(c => c.showWhen?.operator === 'equals');

    if (hasMutuallyExclusiveEquals) {
      const candidateBranches = [];
      const optMap = new Map();
      for (const opt of node.options || []) {
        optMap.set(String(opt.label || '').trim(), Number(opt.score) || 0);
      }
      for (const c of children) {
        const val = String(c.showWhen?.value || '').trim();
        if (c.showWhen?.operator === 'equals' && val && !optMap.has(val)) {
          optMap.set(val, 0);
        }
      }
      if (!optMap.size) optMap.set('', 0);

      for (const [ansVal, baseScore] of optMap.entries()) {
        let totalBranch = Math.max(0, baseScore);
        for (const child of children) {
          if (matchesShowWhenRule(child.showWhen, ansVal)) {
            totalBranch += evalSubtree(child, nextVisited);
          }
        }
        candidateBranches.push(totalBranch);
      }
      return Math.max(0, ...candidateBranches);
    }

    let total = questionMaxPossibleScore(node);
    for (const child of children) {
      total += evalSubtree(child, nextVisited);
    }
    return total;
  };

  let sum = 0;
  for (const r of roots) {
    sum += evalSubtree(r, new Set());
  }
  return Math.round(sum * 100) / 100;
}

export function calculateVacancyMaxScore(vacancy) {
  const v = normalizeVacancy(vacancy || {});
  const maxLocationScore = v.allCities
    ? Math.max(v.primaryLocationScore, 0)
    : Math.max(v.primaryLocationScore, v.otherLocationScore, 0);
  const maxQuestionScore = calculateQuestionTreeMaxScore(v.questions);
  return Math.round((maxLocationScore + maxQuestionScore) * 100) / 100;
}

export function calculateCandidateScore(vacancy, city = '', district = '', answers = {}, globalScoringConfig = null) {
  const v = normalizeVacancy(vacancy || {});
  const cfg = normalizeRecruitmentScoringConfig(globalScoringConfig || {});
  const isPrimary = v.allCities ? true : isPrimaryDistrictMatch(v.primaryDistricts, city, district);
  const locationType = v.allCities ? 'Semua Kota' : (isPrimary ? 'Lokasi Utama' : 'Lokasi Lain');
  const locationScore = v.allCities ? v.primaryLocationScore : (isPrimary ? v.primaryLocationScore : v.otherLocationScore);
  const maxLocationScore = v.allCities
    ? Math.max(v.primaryLocationScore, 0)
    : Math.max(v.primaryLocationScore, v.otherLocationScore, 0);

  let questionScore = 0;
  let disqualified = false;
  let disqualifyReason = '';
  let needsReview = false;
  let reviewReason = '';
  const maxQuestionScore = calculateQuestionTreeMaxScore(v.questions);
  const questionBreakdown = [];
  const normOpt = val => String(val ?? '').trim().toLocaleLowerCase('id').replace(/\s+/g, ' ');

  for (const q of v.questions) {
    const visible = isQuestionVisible(q, answers, v.questions);
    if (!visible) continue;

    const rawVal = answers?.[q.id];
    let earned = 0;
    let matchedOutcome = '';
    let matchedSkip = false;

    if (q.type === 'dropdown' || q.type === 'radio') {
      const selectedText = String(rawVal ?? '').trim();
      const selectedNorm = normOpt(selectedText);
      const matched = q.options.find(opt => opt.label === selectedText)
        || (selectedNorm ? q.options.find(opt => normOpt(opt.label) === selectedNorm) : null);
      earned = matched ? matched.score : 0;
      if (matched) {
        if (matched.outcome) matchedOutcome = matched.outcome;
        if (matched.skipToUpload) matchedSkip = true;
      }
    } else if (q.type === 'checkbox') {
      const selectedList = Array.isArray(rawVal)
        ? rawVal.map(x => String(x || '').trim())
        : (typeof rawVal === 'string' && rawVal.trim() ? rawVal.split(',').map(s => s.trim()).filter(Boolean) : []);
      const selectedNormSet = new Set(selectedList.map(normOpt).filter(Boolean));
      for (const opt of q.options) {
        if (selectedList.includes(opt.label) || selectedNormSet.has(normOpt(opt.label))) {
          earned += opt.score;
        }
      }
      const cap = Number(q.maxScore);
      if (Number.isFinite(cap) && cap > 0) {
        earned = Math.min(earned, cap);
      }
    } else {
      const hasValue = String(rawVal ?? '').trim() !== '';
      earned = hasValue ? q.filledScore : 0;
    }

    if (matchedOutcome === 'fail' || matchedSkip) {
      disqualified = true;
      if (!disqualifyReason) disqualifyReason = q.label;
    } else if (matchedOutcome === 'review') {
      needsReview = true;
      if (!reviewReason) reviewReason = q.label;
    }

    const qMax = questionMaxPossibleScore(q);
    questionScore += earned;
    const entry = {
      id: q.id,
      label: q.label,
      type: q.type,
      answer: rawVal ?? '',
      score: earned,
      points: earned,
      maxPoints: qMax
    };
    if (matchedOutcome) entry.outcome = matchedOutcome;
    if (matchedSkip) entry.skipToUpload = true;
    questionBreakdown.push(entry);
  }

  const totalScore = Math.round((locationScore + questionScore) * 100) / 100;
  const maxScore = Math.round((maxLocationScore + maxQuestionScore) * 100) / 100;
  const percentageScore = maxScore > 0
    ? Math.max(0, Math.round((totalScore / maxScore) * 10000) / 100)
    : 0;
  const activeMode = v.minScoreMode !== 'inherit' ? v.minScoreMode : cfg.scoringMode;
  const threshold = v.minScore !== null && v.minScore !== undefined ? v.minScore : cfg.defaultMinScore;
  const effectiveScore = activeMode === 'points' ? totalScore : percentageScore;
  const meetsThreshold = activeMode === 'points'
    ? effectiveScore >= threshold
    : (maxScore > 0 && percentageScore >= threshold);
  const recommended = !disqualified && meetsThreshold;
  const recommendation = disqualified
    ? 'Gugur'
    : (recommended ? 'Direkomendasikan' : 'Belum Ditentukan');

  return {
    locationType,
    locationScore,
    maxLocationScore,
    questionScore: Math.round(questionScore * 100) / 100,
    totalScore,
    maxScore,
    percentageScore,
    threshold,
    scoringMode: activeMode,
    disqualified,
    disqualifyReason,
    needsReview,
    reviewReason,
    recommended,
    recommendation,
    questionBreakdown
  };
}

export function findVacancyForLead(positionName = '', vacancies = []) {
  const raw = String(positionName || '').trim();
  if (!raw || !Array.isArray(vacancies) || !vacancies.length) return null;
  const lower = raw.toLocaleLowerCase('id');
  const slug = slugifyKey(raw, '');
  return vacancies.find(v => String(v?.name || '').trim().toLocaleLowerCase('id') === lower)
    || vacancies.find(v => String(v?.id || '').trim().toLocaleLowerCase('id') === lower)
    || (slug ? vacancies.find(v => slugifyKey(v?.name || '', '') === slug) : null)
    || null;
}

export function extractLeadAnswersForVacancy(lead = {}, vacancy = null) {
  const exp = lead?.experience_details && typeof lead.experience_details === 'object'
    ? lead.experience_details
    : {};
  const answers = {};
  for (const [k, v] of Object.entries(exp)) {
    if (k === '_scoring') continue;
    answers[k] = v;
  }

  const breakdown = Array.isArray(exp._scoring?.questionBreakdown) ? exp._scoring.questionBreakdown : [];
  if (breakdown.length && Array.isArray(vacancy?.questions)) {
    const byId = new Map();
    const byLabel = new Map();
    for (const item of breakdown) {
      if (!item) continue;
      if (item.id) byId.set(String(item.id).trim(), item.answer);
      if (item.label) byLabel.set(String(item.label).trim().toLocaleLowerCase('id'), item.answer);
    }
    for (const q of vacancy.questions) {
      const existing = answers[q.id];
      const hasExisting = Array.isArray(existing)
        ? existing.length > 0
        : String(existing ?? '').trim() !== '';
      if (hasExisting) continue;
      if (byId.has(q.id)) {
        answers[q.id] = byId.get(q.id);
      } else {
        const labelKey = String(q.label || '').trim().toLocaleLowerCase('id');
        if (labelKey && byLabel.has(labelKey)) {
          answers[q.id] = byLabel.get(labelKey);
        }
      }
    }
  }

  return answers;
}

export function recalculateLeadScore(lead = {}, vacancies = [], globalScoringConfig = null) {
  if (!lead || typeof lead !== 'object') return null;
  const matchedVacancy = findVacancyForLead(lead.position, vacancies);
  if (matchedVacancy) {
    const answers = extractLeadAnswersForVacancy(lead, matchedVacancy);
    return calculateCandidateScore(
      matchedVacancy,
      lead.city || '',
      lead.district || '',
      answers,
      globalScoringConfig
    );
  }
  const legacy = lead?.experience_details?._scoring;
  if (legacy && typeof legacy === 'object' && legacy.totalScore !== undefined) {
    return legacy;
  }
  return null;
}

export function buildShareUrl(baseHref, positionName = '', sourceName = '', extraParams = {}) {
  const url = new URL(baseHref);
  url.search = '';
  if (String(positionName || '').trim()) {
    url.searchParams.set('posisi', String(positionName).trim());
  }
  if (String(sourceName || '').trim()) {
    url.searchParams.set('sumber', String(sourceName).trim());
  }
  if (extraParams && typeof extraParams === 'object') {
    for (const [key, val] of Object.entries(extraParams)) {
      if (String(val ?? '').trim()) {
        url.searchParams.set(key, String(val).trim());
      }
    }
  }
  return url.toString();
}

function formatWaAnswerValue(val) {
  if (Array.isArray(val)) return val.map(x => String(x ?? '').trim()).filter(Boolean).join(', ');
  return String(val ?? '').trim();
}

export function buildStage1WhatsAppMessage(payload = {}, vacancy = null, applySchema = null, referenceId = '') {
  const name = String(payload.name || payload.full_name || '').trim() || '-';
  const position = String(payload.position || '').trim() || '-';
  const city = String(payload.city || '').trim() || '-';
  const district = String(payload.district || '').trim() || '-';
  const ref = String(referenceId || payload.referenceId || payload.id || '').trim() || '-';
  const exp = (payload.experience && typeof payload.experience === 'object') ? payload.experience : {};
  const custom = (payload.customFields && typeof payload.customFields === 'object') ? payload.customFields : {};
  const normalizedVacancy = vacancy ? normalizeVacancy(vacancy) : null;
  const brandKey = String(payload.brand || exp._brand || '').trim().toLowerCase();
  const companyHeading = brandKey === 'reholz'
    ? 'PT. RADIN MITRA LESTARI (REHOLZ)'
    : 'PT. MITRA BINAMANDIRI MAKMUR';

  const experienceLines = [];
  const coveredKeys = new Set();

  if (normalizedVacancy && Array.isArray(normalizedVacancy.questions)) {
    for (const q of normalizedVacancy.questions) {
      coveredKeys.add(q.id);
      if (!isQuestionVisible(q, exp, normalizedVacancy.questions)) continue;
      const ans = formatWaAnswerValue(exp[q.id]);
      if (ans) {
        const cleanLabel = String(q.label || q.id).trim().replace(/:$/, '');
        experienceLines.push(`* ${cleanLabel}: ${ans}`);
      }
    }
  }

  for (const [key, val] of Object.entries(exp)) {
    if (coveredKeys.has(key) || String(key).startsWith('_')) continue;
    const ans = formatWaAnswerValue(val);
    if (ans) {
      experienceLines.push(`* ${key}: ${ans}`);
    }
  }

  if (applySchema && Array.isArray(applySchema.fields)) {
    for (const field of applySchema.fields) {
      if (field.system) continue;
      const ans = formatWaAnswerValue(custom[field.id]);
      if (ans) {
        const cleanLabel = String(field.label || field.id).trim().replace(/:$/, '');
        experienceLines.push(`* ${cleanLabel}: ${ans}`);
      }
    }
  } else {
    for (const [key, val] of Object.entries(custom)) {
      if (String(key).startsWith('_')) continue;
      const ans = formatWaAnswerValue(val);
      if (ans) experienceLines.push(`* ${key}: ${ans}`);
    }
  }

  const locField = applySchema?.fields?.find?.(f => f.id === 'location' || f.type === 'system_location');
  const includeLocation = locField ? locField.enabled !== false : true;

  const lines = [
    'Yth. HRD',
    companyHeading,
    '',
    `Nama kandidat: ${name}`,
    `Posisi dilamar: ${position}`,
    ...(includeLocation ? [`Kabupaten/Kota: ${city}`, `Kecamatan: ${district}`] : [])
  ];

  if (experienceLines.length) {
    lines.push('', 'PENGALAMAN KERJA', ...experienceLines);
  }

  lines.push('', `Referensi: ${ref}`, '', 'Terimakasih');
  return lines.join('\n');
}

export function buildStage1WhatsAppUrl(payload = {}, vacancy = null, applySchema = null, referenceId = '', waNumber = HR_WHATSAPP_NUMBER) {
  const cleanNumber = String(waNumber || HR_WHATSAPP_NUMBER).replace(/\D/g, '') || HR_WHATSAPP_NUMBER;
  const text = buildStage1WhatsAppMessage(payload, vacancy, applySchema, referenceId);
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(text)}`;
}

// ============================================================================
// Recruitment (/apply) Import / Export & Kota - Kecamatan Reference Catalog
// ============================================================================
export const RECRUIT_VACANCY_IMPORT_HEADERS = [
  'Position',
  'Active',
  'Primary_Districts',
  'Primary_Loc_Score',
  'Other_Loc_Label',
  'Other_Loc_Score',
  'Min_Score',
  'Min_Mode'
];

export const RECRUIT_QUESTION_IMPORT_HEADERS = [
  'Position',
  'Order',
  'Question_ID',
  'Question_Text',
  'Type',
  'Required',
  'Placeholder',
  'Filled_Score',
  'Options_Score',
  'Show_If_Question_ID',
  'Show_If_Operator',
  'Show_If_Value'
];

export const RECRUIT_CITY_REF_HEADERS = [
  'No',
  'Kota_Kabupaten',
  'Kecamatan',
  'Token_Primary_Districts'
];

export function buildDistrictReferenceRows(districtsByCity = DISTRICTS_BY_CITY) {
  const rows = [];
  let no = 1;
  for (const [city, districts] of Object.entries(districtsByCity || {})) {
    for (const district of (districts || [])) {
      rows.push({
        No: no++,
        Kota_Kabupaten: city,
        Kecamatan: district,
        Token_Primary_Districts: normalizeDistrictToken(city, district)
      });
    }
  }
  return rows;
}

export function formatOptionsScoreString(options = []) {
  return (Array.isArray(options) ? options : [])
    .filter(opt => String(opt?.label || '').trim())
    .map(opt => `${String(opt.label).trim()}:${toNumberScore(opt.score, 0)}`)
    .join(' | ');
}

export function parseOptionsScoreString(raw = '') {
  if (Array.isArray(raw)) {
    return raw.map(opt => {
      if (typeof opt === 'string') return parseOptionsScoreString(opt)[0] || null;
      const label = String(opt?.label || '').trim();
      return label ? { label, score: toNumberScore(opt?.score, 0) } : null;
    }).filter(Boolean);
  }
  const text = String(raw ?? '').trim();
  if (!text) return [];
  const parts = text.split(/\s*(?:\||;|\r?\n)\s*/).map(s => s.trim()).filter(Boolean);
  return parts.map(part => {
    const colonIdx = part.lastIndexOf(':');
    if (colonIdx > 0) {
      const candidateScore = part.slice(colonIdx + 1).trim();
      if (/^-?\d+(?:[.,]\d+)?$/.test(candidateScore)) {
        const label = part.slice(0, colonIdx).trim();
        const score = toNumberScore(candidateScore.replace(',', '.'), 0);
        return label ? { label, score } : null;
      }
    }
    return { label: part, score: 0 };
  }).filter(Boolean);
}

export function buildRecruitmentExportSheets(vacancies = DEFAULT_VACANCIES, districtsByCity = DISTRICTS_BY_CITY) {
  const list = normalizeVacancyList(vacancies);
  const vacancyRows = list.map(v => ({
    Position: v.name,
    Active: v.active !== false ? 'YES' : 'NO',
    Primary_Districts: (v.primaryDistricts || []).join(', '),
    Primary_Loc_Score: v.primaryLocationScore,
    Other_Loc_Label: v.otherLocationLabel,
    Other_Loc_Score: v.otherLocationScore,
    Min_Score: v.minScore ?? '',
    Min_Mode: v.minScoreMode || 'inherit'
  }));

  const questionRows = [];
  for (const v of list) {
    (v.questions || []).forEach((q, idx) => {
      const hasOptions = ['dropdown', 'radio', 'checkbox'].includes(q.type);
      questionRows.push({
        Position: v.name,
        Order: idx + 1,
        Question_ID: q.id,
        Question_Text: q.label,
        Type: q.type,
        Required: q.required !== false ? 'YES' : 'NO',
        Placeholder: q.placeholder || '',
        Filled_Score: hasOptions ? 0 : toNumberScore(q.filledScore, 0),
        Options_Score: hasOptions ? formatOptionsScoreString(q.options) : '',
        Show_If_Question_ID: q.showWhen?.questionId || '',
        Show_If_Operator: q.showWhen?.operator || '',
        Show_If_Value: q.showWhen?.value || ''
      });
    });
  }

  return {
    vacancyRows,
    questionRows,
    districtRefRows: buildDistrictReferenceRows(districtsByCity)
  };
}

function readRowCell(row, aliases = []) {
  if (!row || typeof row !== 'object') return '';
  const keys = Object.keys(row);
  for (const alias of aliases) {
    if (alias in row && row[alias] !== undefined && row[alias] !== null) return row[alias];
  }
  const normAliases = aliases.map(a => a.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const k of keys) {
    const nk = String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normAliases.includes(nk) && row[k] !== undefined && row[k] !== null) return row[k];
  }
  return '';
}

function parseBoolCell(raw, fallback = true) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return fallback;
  if (['NO', 'TIDAK', 'FALSE', '0', 'NONAKTIF', 'INACTIVE', 'N'].includes(s)) return false;
  if (['YES', 'YA', 'TRUE', '1', 'AKTIF', 'ACTIVE', 'Y'].includes(s)) return true;
  return fallback;
}

export function parseRecruitmentImportRows(vacancyRawRows = [], questionRawRows = [], existingVacancies = []) {
  const errors = [];
  const warnings = [];
  const existingList = normalizeVacancyList(existingVacancies || []);
  const existingByName = new Map(existingList.map(v => [v.name.toLocaleLowerCase('id'), v]));

  const qGrouped = new Map();
  const qRowsArr = Array.isArray(questionRawRows) ? questionRawRows : [];
  qRowsArr.forEach((rawRow, idx) => {
    const posName = String(readRowCell(rawRow, ['Position', 'Posisi', 'Lowongan'])).trim();
    const qText = String(readRowCell(rawRow, ['Question_Text', 'Question', 'Pertanyaan', 'Label'])).trim();
    if (!posName && !qText) return;
    if (!posName || !qText) {
      errors.push(`Questions baris ${idx + 2}: Position dan Question_Text wajib diisi.`);
      return;
    }
    const key = posName.toLocaleLowerCase('id');
    if (!qGrouped.has(key)) qGrouped.set(key, []);
    const orderNum = Number(readRowCell(rawRow, ['Order', 'Urutan', 'No']));
    const rawType = String(readRowCell(rawRow, ['Type', 'Tipe'])).trim().toLowerCase() || 'text';
    const type = VALID_QUESTION_TYPES.has(rawType) ? rawType : 'text';
    if (!VALID_QUESTION_TYPES.has(rawType) && rawType !== '') {
      warnings.push(`Pertanyaan "${qText}" (${posName}): tipe "${rawType}" diubah ke "text".`);
    }
    const qId = String(readRowCell(rawRow, ['Question_ID', 'ID'])).trim() || slugifyKey(qText, `q_${idx + 1}`);
    const optionsRaw = readRowCell(rawRow, ['Options_Score', 'Options', 'Opsi_Skor']);
    const hasOptions = ['dropdown', 'radio', 'checkbox'].includes(type);
    const options = hasOptions ? parseOptionsScoreString(optionsRaw) : [];
    if (hasOptions && !options.length) {
      warnings.push(`Pertanyaan "${qText}" (${posName}) bertipe ${type} namun Options_Score kosong.`);
    }
    const showParent = String(readRowCell(rawRow, ['Show_If_Question_ID', 'Parent_ID', 'Tampil_Jika_ID'])).trim();
    const showOpRaw = String(readRowCell(rawRow, ['Show_If_Operator', 'Operator'])).trim().toLowerCase() || 'equals';
    const showVal = String(readRowCell(rawRow, ['Show_If_Value', 'Show_If_Answer', 'Jawaban_Pemicu'])).trim();

    qGrouped.get(key).push({
      _order: Number.isFinite(orderNum) ? orderNum : idx + 1,
      id: qId,
      label: qText,
      type,
      required: parseBoolCell(readRowCell(rawRow, ['Required', 'Wajib']), true),
      placeholder: String(readRowCell(rawRow, ['Placeholder'])).trim(),
      filledScore: hasOptions ? 0 : toNumberScore(readRowCell(rawRow, ['Filled_Score', 'Skor_Isi']), 0),
      options,
      showWhen: showParent && showVal
        ? { questionId: showParent, operator: VALID_SHOW_OPERATORS.has(showOpRaw) ? showOpRaw : 'equals', value: showVal }
        : null
    });
  });

  const resultMap = new Map();
  const vRowsArr = Array.isArray(vacancyRawRows) ? vacancyRawRows : [];
  vRowsArr.forEach((rawRow, idx) => {
    const posName = String(readRowCell(rawRow, ['Position', 'Posisi', 'Lowongan', 'Name'])).trim();
    if (!posName) return;
    const key = posName.toLocaleLowerCase('id');
    const prev = existingByName.get(key);
    const rawDistricts = String(readRowCell(rawRow, ['Primary_Districts', 'Lokasi_Utama', 'Districts'])).trim();
    const primaryDistricts = rawDistricts
      ? rawDistricts.split(/\s*(?:,|;|\||\r?\n)\s*/).map(s => s.trim()).filter(Boolean)
      : (prev?.primaryDistricts ? [...prev.primaryDistricts] : [...DEFAULT_PRIMARY_DISTRICTS]);

    const rawMinScore = readRowCell(rawRow, ['Min_Score', 'Skor_Minimal']);
    const minScore = String(rawMinScore ?? '').trim() === '' ? null : toNumberScore(rawMinScore, null);
    const rawMinMode = String(readRowCell(rawRow, ['Min_Mode', 'Mode_Minimal'])).trim().toLowerCase();
    const minScoreMode = ['percentage', 'points', 'inherit'].includes(rawMinMode) ? rawMinMode : 'inherit';

    const questionsFromSheet = qGrouped.get(key);
    const orderedQuestions = questionsFromSheet
      ? [...questionsFromSheet].sort((a, b) => a._order - b._order)
      : (prev?.questions ? structuredClone(prev.questions) : []);

    resultMap.set(key, normalizeVacancy({
      id: prev?.id || slugifyKey(posName, `lowongan_${idx + 1}`),
      name: posName,
      active: parseBoolCell(readRowCell(rawRow, ['Active', 'Aktif', 'Status']), true),
      primaryDistricts,
      primaryLocationScore: toNumberScore(readRowCell(rawRow, ['Primary_Loc_Score', 'Skor_Lokasi_Utama']), prev?.primaryLocationScore ?? 20),
      otherLocationLabel: String(readRowCell(rawRow, ['Other_Loc_Label', 'Label_Lokasi_Lain'])).trim() || prev?.otherLocationLabel || 'Area selain lokasi utama',
      otherLocationScore: toNumberScore(readRowCell(rawRow, ['Other_Loc_Score', 'Skor_Lokasi_Lain']), prev?.otherLocationScore ?? 10),
      minScore,
      minScoreMode,
      questions: orderedQuestions
    }, idx));
  });

  // Allow questions-only import when no Vacancies sheet rows were passed
  if (!resultMap.size && qGrouped.size) {
    for (const [key, qList] of qGrouped.entries()) {
      const prev = existingByName.get(key);
      const posName = prev?.name || qList[0]?.Position || key;
      const ordered = [...qList].sort((a, b) => a._order - b._order);
      resultMap.set(key, normalizeVacancy({
        ...(prev ? structuredClone(prev) : createStarterVacancy(posName)),
        questions: ordered
      }));
    }
  }

  const vacancies = normalizeVacancyList([...resultMap.values()]);
  return { vacancies, errors, warnings };
}
