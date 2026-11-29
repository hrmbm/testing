import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { read, utils } from '../node_modules/xlsx/xlsx.mjs';
import {
  DEFAULT_VACANCIES,
  DEFAULT_RECRUITMENT_SCORING_CONFIG,
  normalizeRecruitmentScoringConfig,
  calculateCandidateScore,
  buildApplicationPdfTitle
} from '../assets/js/vacancy-logic.js';
import {
  DEFAULT_OPS_SETTINGS,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_REPORT_TOTAL_COLUMNS,
  normalizeOpsSettings,
  calculateEkstraMeal
} from '../assets/js/ops-settings-logic.js';
import {
  SEED_STATIONERY_ITEMS,
  SEED_STATIONERY_MOVEMENTS,
  SEED_EMPLOYEES,
  SEED_DRIVERS,
  SEED_STAFF_SAMPLES,
  SEED_ATTENDANCE_BATCHES,
  SEED_ATTENDANCE_EVENTS,
  SEED_STAFF_REVIEWS,
  SEED_STAFF_MEAL_OVERRIDES,
  SEED_DRIVER_RECONCILIATIONS
} from '../assets/js/ops-seed-data.js';
import {
  parseExcelOrTextDate,
  parseAttendanceDateTime,
  parseLaporanTransaksiRows,
  parseDataPresensiRows,
  parseRadinAttendanceRows,
  buildAttendanceBatchResult,
  getStaffPayrollPeriodWindow,
  getWeeklyMealPeriodWindow,
  processStaffAttendancePeriod,
  processStaffMealAllowanceReport,
  computeEmployeeDirectoryDelta,
  parseCutiSpreadsheetRows,
  evaluateCutiConfirmationGate,
  resolveStaffWorkSchedule,
  evaluateStaffArrivalStatus,
  evaluateStaffDepartureStatus,
  resolveStaffDayMealEligibility,
  getIndonesianNationalHolidaysPreset,
  parseHolidayImportRows,
  resolveDefaultStaffFocusDate,
  countPendingStaffForSelectedDate,
  groupMealReportByDepartment
} from '../assets/js/attendance-logic.js';
import { buildDeptPdfSheetHtml, buildSummaryPdfSheetHtml, buildStaffMealGlobalPrintSheetHtml } from '../assets/js/driver-reports.js';
import {
  isEligibleDriver,
  getEligibleDrivers,
  getDriverPeriodWindow,
  computeDriverDayMetrics,
  computeDriverWorkHours,
  validateDriverSchedules,
  generateDriverChecksheetGrid,
  lookupOvertimeTariff,
  reconcileDriverSchedulesAndAttendance,
  buildDriverTimeChecksheetData,
  terbilangRupiah,
  calculateDriverPayrollPeriod
} from '../assets/js/driver-logic.js';
import {
  resolveCanonicalSloc,
  applyStationeryTransaction,
  applyStationeryBatchTransactions,
  normalizeMaterialCode,
  generateNextMaterialCode,
  generateNextDepartmentCode,
  normalizeStationeryItems,
  normalizeStationeryDepartments,
  buildStationeryReports,
  sliceTopFavoriteItems,
  buildDepartmentUsageChartData,
  computeNextPurchasePlanWindow,
  buildPurchasePlanSuggestions,
  classifyPurchasePlanFrequency,
  buildPurchaseRequisitionWorkspaceRows,
  buildNextPrDraftCode,
  buildPurchaseRequisitionPrintData,
  STATIONERY_MASTER_IMPORT_HEADERS,
  STATIONERY_MASTER_SAMPLE_ROW,
  parseStationeryMasterImportRows,
  importStationeryMasterDataset,
  parseStationeryMovementImportRows,
  importStationeryMovementsDataset
} from '../assets/js/stationery-logic.js';

// Helper removed (deleted obsolete Project Tambahan fixtures)

test('Recruitment scoring config, per-vacancy thresholds, and PDF title formatting work accurately', () => {
  const cfg = normalizeRecruitmentScoringConfig({ defaultMinScore: 65, scoringMode: 'percentage', requireQualificationForWa: true });
  assert.equal(cfg.defaultMinScore, 65);
  assert.equal(cfg.scoringMode, 'percentage');

  const spray = DEFAULT_VACANCIES.find(v => v.id === 'spray');
  const qual = calculateCandidateScore(spray, 'Pasuruan', 'Purwosari', {
    sprayType: 'Kayu',
    company: 'PT Maju',
    duration: 'Lebih dari 6 bulan',
    explanation: 'Finishing semprot wood'
  }, cfg);
  assert.equal(qual.totalScore, 100);
  assert.equal(qual.percentageScore, 100);
  assert.equal(qual.recommended, true);
  assert.equal(qual.recommendation, 'Direkomendasikan');

  const nonQual = calculateCandidateScore(spray, 'Malang', 'Dau', {
    sprayType: 'Besi',
    company: 'Bengkel',
    duration: 'Kurang dari 6 bulan',
    explanation: ''
  }, cfg);
  assert.equal(nonQual.totalScore, 45);
  assert.equal(nonQual.percentageScore, 45);
  assert.equal(nonQual.recommended, false);
  assert.equal(nonQual.recommendation, 'Belum Ditentukan');

  // Per-vacancy threshold in points mode
  const customSpray = { ...spray, minScore: 40, minScoreMode: 'points' };
  const overrideRes = calculateCandidateScore(customSpray, 'Malang', 'Dau', {
    sprayType: 'Besi',
    duration: 'Kurang dari 6 bulan',
    explanation: ''
  }, cfg);
  assert.equal(overrideRes.threshold, 40);
  assert.equal(overrideRes.scoringMode, 'points');
  assert.equal(overrideRes.recommended, true);

  assert.equal(buildApplicationPdfTitle({ full_name: 'Budi Santoso', position: 'CNC' }), 'Budi Santoso - CNC');
  assert.equal(buildApplicationPdfTitle({ application_data: { nama: 'Sari: Indah/Putri', posisi: 'QC*' } }), 'Sari Indah Putri - QC');
  assert.equal(normalizeRecruitmentScoringConfig().defaultMinScore, DEFAULT_RECRUITMENT_SCORING_CONFIG.defaultMinScore);
});

test('Attendance parsers, Cuti #REF! handling, DK 174 canonical seeds, and cleared attendance seeds work cleanly', () => {
  // Laporan Transaksi punch parser
  const txAoa = [
    ['NO. ID', 'NIK', 'NAMA', 'WAKTU', 'STATUS', 'STATUS BARU', 'PENGECUALIAN'],
    ['101', 'ST 130116', 'ABD. KHAMID', '2026-11-02 07:14:22', 'C/Masuk', '', 'OK'],
    ['101', 'ST 130116', 'ABD. KHAMID', '2026-11-02 17:04:10', 'C/Keluar', '', 'OK']
  ];
  const txRows = parseLaporanTransaksiRows(txAoa);
  assert.equal(txRows.length, 2);
  assert.ok(txRows.every(r => /^\d{4}-\d{2}-\d{2}$/.test(r.work_date)));

  // Data Presensi summary parser
  const prAoa = [
    ['DEPARTEMEN', 'NAMA', 'NO.ID', 'TGL/WAKTU', 'LOKASI ID', 'NO.PIN'],
    ['QC OUTDOOR', 'ABDUL AJIS', '102', '2026-11-02 07:22:00', '1', 'ST 130117']
  ];
  const prRows = parseDataPresensiRows(prAoa);
  assert.equal(prRows.length, 1);
  assert.equal(prRows[0].employee_no, 'ST 130117');

  // Radin facial-clockin matrix parser
  const radAoa = [
    ['Employee ID', 'Date', 'Full Name', 'Attendance Code', 'Check In', 'Check Out', 'Organization'],
    ['ST 000002', '2026-11-11', 'FLORENCIA IRENA', 'H', '07:55', '17:05', 'MARKETING & OPERATION'],
    ['ST 000002', '2026-11-12', 'FLORENCIA IRENA', 'H', '07:58', '17:10', 'MARKETING & OPERATION']
  ];
  const radRows = parseRadinAttendanceRows(radAoa);
  assert.equal(radRows.length, 2);
  assert.ok(radRows.every(r => r.source_type === 'radin_xlsx'));

  // Cuti spreadsheet parser flags #REF! errors and normalizes company entity -> MITRA/REHOLZ
  const cutiAoa = [
    ['NO', 'NAMA', 'PT', 'TGL MASUK', '', 'JATAH CUTI', 'CUTI BERSAMA', '', 'TGL1', '', '', '', '', '', '', 'RENEWAL', 'PERIODE'],
    ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    [1, 'ABD. KHAMID', 'PT. Mitra Binamandiri Makmur', '2004-11-05', '', 12, 4, '', '', '', '', '', '', '', '', '2027-06-15', '2026-2027'],
    [2, 'ELIAN PURBONEGORO', 'PT Radin Mitra Lestari', '2019-11-28', '', 12, 4, '', '2026-08-10', '', '', '', '', '', '', '2026-12-20', '2026-2027'],
    ['', 'ERR ROW', 'MITRA', '#REF!', '', 12, 4, '', '', '', '', '', '', '', '', '#REF!', '']
  ];
  const { rows: cutiRows, errors: cutiErrors } = parseCutiSpreadsheetRows(cutiAoa, SEED_STAFF_SAMPLES, DEFAULT_OPS_SETTINGS);
  assert.equal(cutiRows.length, 3);
  assert.equal(cutiRows[0].pt_entity, 'MITRA');
  assert.equal(cutiRows[1].pt_entity, 'REHOLZ');
  assert.equal(cutiRows[1].remaining_leave, 7);
  assert.ok(cutiErrors.some(e => e.includes('#REF!')), 'Cuti parser must flag #REF! errors cleanly instead of NaN');
  assert.ok(cutiRows.every(r => Number.isFinite(r.remaining_leave)));

  // Canonical DK 174 & ATK 121 seed checks + cleared attendance database seeds
  assert.equal(SEED_EMPLOYEES.length, 174);
  assert.equal(SEED_DRIVERS.length, 8);
  assert.equal(SEED_STAFF_SAMPLES.length, 166);
  assert.equal(SEED_STATIONERY_ITEMS.length, 121);
  assert.equal(SEED_ATTENDANCE_BATCHES.length, 0);
  assert.equal(SEED_ATTENDANCE_EVENTS.length, 0);
  assert.equal(SEED_STAFF_REVIEWS.length, 0);
  assert.equal(SEED_STAFF_MEAL_OVERRIDES.length, 0);
  assert.equal(SEED_DRIVER_RECONCILIATIONS.length, 0);

  // Verify mixed Excel serial and dd/mm/yy date parsing
  assert.equal(parseExcelOrTextDate('20/6/26'), '2026-06-20');
  assert.equal(parseExcelOrTextDate('29/12/05'), '2005-12-29');
  assert.equal(parseExcelOrTextDate('#REF!'), null);
  assert.equal(parseAttendanceDateTime('11/10/2026 7:29:15 AM')?.time, '07:29:15');
  assert.equal(parseAttendanceDateTime('11/10/2026 4:05:00 PM')?.time, '16:05:00');
});

test('Attendance deduplication, late cutoff 07:30:59, Driver exemption, and confirmed HR review lock work properly', () => {
  const emp = [
    { employee_no: 'ST 130117', full_name: 'ABDUL AJIS', position: 'QC', home_base: 'PASURUAN', company_entity: 'PT MBM', join_date: '2013-01-17' },
    { employee_no: 'KT 190403', full_name: 'ACHMAD FAUZI', position: 'SOPIR', home_base: 'PASURUAN', company_entity: 'PT MBM', join_date: '2019-04-12' }
  ];

  const firstBatch = buildAttendanceBatchResult({
    filename: 'batch1.xls',
    sourceType: 'mitra_transaksi',
    rawPunches: [
      { employee_no: 'ST 130117', work_date: '2026-11-02', punch_time: '07:30:59', raw_code: 'IN' },
      { employee_no: 'ST 130117', work_date: '2026-11-03', punch_time: '07:31:00', raw_code: 'IN' },
      { employee_no: 'KT 190403', work_date: '2026-11-03', punch_time: '08:15:00', raw_code: 'IN' },
      { employee_no: 'UNKNOWN-99', work_date: '2026-11-03', punch_time: '07:20:00', raw_code: 'IN' }
    ],
    existingEvents: [],
    employees: emp
  });
  assert.equal(firstBatch.accepted.length, 4);
  assert.equal(firstBatch.exceptions.length, 1);

  // Re-upload same punches must yield 0 accepted + 4 duplicates
  const dupBatch = buildAttendanceBatchResult({
    filename: 'batch1-retry.xls',
    sourceType: 'mitra_transaksi',
    rawPunches: [
      { employee_no: 'ST 130117', work_date: '2026-11-02', punch_time: '07:30:59', raw_code: 'IN' },
      { employee_no: 'ST 130117', work_date: '2026-11-03', punch_time: '07:31:00', raw_code: 'IN' },
      { employee_no: 'KT 190403', work_date: '2026-11-03', punch_time: '08:15:00', raw_code: 'IN' },
      { employee_no: 'UNKNOWN-99', work_date: '2026-11-03', punch_time: '07:20:00', raw_code: 'IN' }
    ],
    existingEvents: firstBatch.accepted,
    employees: emp
  });
  assert.equal(dupBatch.accepted.length, 0);
  assert.equal(dupBatch.duplicateCount, 4);

  const win = getStaffPayrollPeriodWindow('2026-11');
  assert.equal(win.startDate, '2026-10-06');
  assert.equal(win.endDate, '2026-11-05');
  assert.equal(win.dates.length, 31);

  const processed = processStaffAttendancePeriod({
    periodKey: '2026-11',
    employees: emp,
    rawEvents: firstBatch.accepted,
    calendarDays: [{ cal_date: '2026-11-01', day_type: 'WEEKEND' }],
    existingReviews: [
      { employee_no: 'ST 130117', work_date: '2026-11-04', final_code: 'CT', is_confirmed: true }
    ]
  });

  const staffSum = processed.summaries.find(s => s.employee_no === 'ST 130117');
  const drvSum = processed.summaries.find(s => s.employee_no === 'KT 190403');
  const day2 = staffSum.days.find(d => d.work_date === '2026-11-02');
  const day3 = staffSum.days.find(d => d.work_date === '2026-11-03');
  const day4 = staffSum.days.find(d => d.work_date === '2026-11-04');
  assert.equal(day2.code, 'H');
  assert.equal(day3.code, 'T');
  assert.equal(day4.code, 'CT');
  assert.equal(day4.is_confirmed, true);
  assert.ok(staffSum.counts.PENDING > 0, 'Unpunched workdays must default to PERLU_PEMERIKSAAN_HR');

  // Driver exempt from late flag T
  const drvDay3 = drvSum.days.find(d => d.work_date === '2026-11-03');
  assert.equal(drvDay3.code, 'H');
});

test('Employee Directory delta computes diff cleanly and Cuti gate respects threshold', () => {
  const existing = [
    { employee_no: 'ST 130116', full_name: 'ABD. KHAMID', department: 'PURCHASING', position: 'MMD', employment_status: 'TETAP' },
    { employee_no: 'ST 130117', full_name: 'ABDUL AJIS', department: 'QC OUTDOOR', position: 'QC', employment_status: 'TETAP' }
  ];
  const incoming = [
    { employee_no: 'ST 130116', full_name: 'ABD. KHAMID', department: 'PURCHASING', position: 'MMD', employment_status: 'TETAP' },
    { employee_no: 'KT 999999', full_name: 'BARU', department: 'HR GA', position: 'SOPIR', employment_status: 'KONTRAK' }
  ];
  const delta = computeEmployeeDirectoryDelta(incoming, existing);
  assert.equal(delta.summary.unchangedCount, 1);
  assert.equal(delta.summary.newCount, 1);
  assert.equal(delta.summary.notFoundCount, 1);

  const gateSoon = evaluateCutiConfirmationGate({ renewal_date: '2026-12-20' }, '2026-11-23');
  assert.equal(gateSoon.requiresConfirmation, true);
  assert.equal(gateSoon.daysUntilRenewal, 27);

  const gateFar = evaluateCutiConfirmationGate({ renewal_date: '2027-06-13' }, '2026-11-23');
  assert.equal(gateFar.requiresConfirmation, false);
});

test('General Staff Work Schedules, exact late/meal cutoffs (07:30:59 vs 07:31:00; 07:35:59 vs 07:36:00), and National Holidays work accurately', () => {
  const staffPasuruan = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 130117');
  const staffKilnDry = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 130116'); // ABD. KHAMID MMD
  const staffSby = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 210202'); // NATHANIA (REHOLZ)
  const staffMitraSby = { ...staffSby, company_entity: 'MITRA', home_base: 'SURABAYA' };
  const staffRadinPasuruan = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 000001'); // BRYAN SOENNARDI (PASURUAN, REHOLZ)

  // Mon-Fri vs Saturday for Pasuruan & Surabaya (MITRA)
  assert.equal(resolveStaffWorkSchedule(staffPasuruan, '2026-11-02').startTime, '07:30');
  assert.equal(resolveStaffWorkSchedule(staffPasuruan, '2026-11-07').endTime, '12:00');
  assert.equal(resolveStaffWorkSchedule(staffMitraSby, '2026-11-02').startTime, '08:00');
  assert.equal(resolveStaffWorkSchedule(staffMitraSby, '2026-11-07').endTime, '12:00');

  // Kiln Dry MMD per-person schedule (ABD. KHAMID starts 07:00)
  const kdMon = resolveStaffWorkSchedule(staffKilnDry, '2026-11-02');
  assert.equal(kdMon.ruleSource, 'kiln_dry_mmd');
  assert.equal(kdMon.startTime, '07:00');

  // REHOLZ (PT Radin Mitra Lestari) stays on radin_hold regardless of Pasuruan/Surabaya home_base
  assert.equal(resolveStaffWorkSchedule(staffSby, '2026-11-02').ruleSource, 'radin_hold');
  assert.equal(resolveStaffWorkSchedule(staffRadinPasuruan, '2026-11-02').ruleSource, 'radin_hold');

  // Manual exception override beats Pasuruan/Kiln Dry defaults
  const withExceptionSettings = normalizeOpsSettings({
    attendance: {
      workSchedules: {
        manualExceptions: [
          { id: 'ex-1', employee_no: 'ST 130117', full_name: 'ABDUL AJIS', homeBase: 'Shift Khusus QC', weekdayStart: '06:30', weekdayEnd: '15:30', saturdayStart: '06:30', saturdayEnd: '11:30', reason: 'Pengecekan awal container' }
        ]
      }
    }
  });
  const exRes = resolveStaffWorkSchedule(staffPasuruan, '2026-11-02', withExceptionSettings);
  assert.equal(exRes.ruleSource, 'manual_exception');
  assert.equal(exRes.startTime, '06:30');

  // Exact cutoffs for 07:30 schedule: 07:30:59 on-time (H), 07:31:00 late (T); 07:35:59 gets meal, 07:36:00 loses meal
  const onTime = evaluateStaffArrivalStatus({ checkInTime: '07:30:59', scheduleStart: '07:30' });
  assert.equal(onTime.isLate, false);
  assert.equal(onTime.code, 'H');
  assert.equal(onTime.getsMealAllowance, true);

  const lateButMeal = evaluateStaffArrivalStatus({ checkInTime: '07:31:00', scheduleStart: '07:30' });
  assert.equal(lateButMeal.isLate, true);
  assert.equal(lateButMeal.code, 'T');
  assert.equal(lateButMeal.getsMealAllowance, true);

  const mealEdge = evaluateStaffArrivalStatus({ checkInTime: '07:35:59', scheduleStart: '07:30' });
  assert.equal(mealEdge.isLate, true);
  assert.equal(mealEdge.getsMealAllowance, true);

  const mealLost = evaluateStaffArrivalStatus({ checkInTime: '07:36:00', scheduleStart: '07:30' });
  assert.equal(mealLost.isLate, true);
  assert.equal(mealLost.getsMealAllowance, false);

  // Manual meal allowance override
  const mealManualYes = evaluateStaffArrivalStatus({
    checkInTime: '07:45:00',
    scheduleStart: '07:30',
    manualMealOverride: { eligible: true, reason: 'Tugas luar pagi' }
  });
  assert.equal(mealManualYes.isLate, true);
  assert.equal(mealManualYes.getsMealAllowance, true);

  // National Holiday Preset & Import parsing
  const preset2026 = getIndonesianNationalHolidaysPreset(2026);
  assert.ok(preset2026.some(h => h.cal_date === '2026-08-17' && h.day_type === 'HOLIDAY'));
  const impHols = parseHolidayImportRows([
    ['Tanggal', 'Keterangan Libur', 'Tipe', 'Alasan'],
    ['2026-11-10', 'Hari Pahlawan (Koreksi)', 'HOLIDAY', 'Keputusan Manajemen']
  ]);
  assert.equal(impHols.length, 1);
  assert.equal(impHols[0].cal_date, '2026-11-10');
});

test('Driver eligibility (SIKUS excluded), period rules, overtime flooring/break, overnight reconciliation & department payroll audit match exact formulas', () => {
  // SIKUS ST 140807 is SOPIR in directory but MUST be excluded from Driver module
  const sikus = SEED_DRIVERS.find(d => d.full_name === 'SIKUS');
  assert.ok(sikus);
  assert.equal(isEligibleDriver(sikus), false);
  const eligible = getEligibleDrivers([...SEED_DRIVERS, ...SEED_STAFF_SAMPLES]);
  assert.equal(eligible.length, 7);
  assert.ok(!eligible.some(d => d.full_name === 'SIKUS'));

  // Period windows P1 (1-15) and P2 (16-end of month)
  const p1Win = getDriverPeriodWindow('2026-11', 'P1');
  const p2Win = getDriverPeriodWindow('2026-11', 'P2');
  assert.equal(p1Win.startDate, '2026-11-01');
  assert.equal(p1Win.endDate, '2026-11-15');
  assert.equal(p2Win.startDate, '2026-11-16');
  assert.equal(p2Win.endDate, '2026-11-30');

  // Overtime tariffs & floor 0.5h rule
  assert.equal(lookupOvertimeTariff(5, false), 104000);
  assert.equal(lookupOvertimeTariff(5.4, false), 104000); // floor 0.5 -> 5.0
  assert.equal(lookupOvertimeTariff(15, false), 364000);
  assert.equal(lookupOvertimeTariff(16, false), 390000);
  assert.equal(lookupOvertimeTariff(8, true), 193000);

  // Proportional < 8h floored to 1h step
  const partialDay = computeDriverDayMetrics({ workDate: '2026-11-02', startTime: '07:00', endTime: '14:45' });
  assert.equal(partialDay.normalHours, 7);
  assert.equal(partialDay.presentDays, 0.875);
  assert.equal(partialDay.normalPay, Math.round(0.875 * 147000));
  assert.equal(partialDay.overtimeHours, 0);

  // Saturday: 5h normal quota, excess > 8h deducted by 1h break (05:48 - 20:09 = 14h21m -> excess 9h21m -> floor 9h -> break -1h = 8h OT)
  const satDay = computeDriverDayMetrics({ workDate: '2026-11-07', startTime: '05:48', endTime: '20:09' });
  assert.equal(satDay.presentDays, 1);
  assert.equal(satDay.normalHours, 5);
  assert.equal(satDay.rawOvertimeHours, 9);
  assert.equal(satDay.breakDeductionHours, 1);
  assert.equal(satDay.overtimeHours, 8);
  assert.equal(satDay.normalPay, 147000);
  assert.equal(satDay.overtimePay, 182000);

  // Sunday: 0 normal days, all hours paid on Holiday OT tariff
  const sunDay = computeDriverDayMetrics({ workDate: '2026-11-08', startTime: '07:00', endTime: '15:00' });
  assert.equal(sunDay.presentDays, 0);
  assert.equal(sunDay.normalPay, 0);
  assert.equal(sunDay.overtimeHours, 8);
  assert.equal(sunDay.overtimePay, 193000);

  // National Holiday on Weekday (2026-11-10): normal 8h = 1 day + overtime on Holiday OT tariff
  const calMap = new Map([['2026-11-10', { cal_date: '2026-11-10', day_type: 'HOLIDAY', label: 'Hari Pahlawan' }]]);
  const natHol = computeDriverDayMetrics({ workDate: '2026-11-10', startTime: '07:00', endTime: '18:00', calendarMap: calMap });
  assert.equal(natHol.presentDays, 1);
  assert.equal(natHol.normalHours, 8);
  assert.equal(natHol.overtimeHours, 3);
  assert.equal(natHol.normalPay, 147000);
  assert.equal(natHol.overtimePay, 63000); // Holiday 3h tariff

  // Backward-compat helper still behaves accurately
  const work = computeDriverWorkHours('07:00', '20:00', { normalWorkHours: 8, isHoliday: false });
  assert.equal(work.normalHours, 8);
  assert.equal(work.overtimeHours, 5);

  const val = validateDriverSchedules([
    { id: '1', employee_no: 'KT 190403', driver_name: 'ACHMAD FAUZI', work_date: '2026-11-02', start_time: '07:00', end_time: '17:00', section: 'Support' },
    { id: '2', employee_no: 'KT 190403', driver_name: 'ACHMAD FAUZI', work_date: '2026-11-02', start_time: '12:00', end_time: '18:00', section: 'Indoor' },
    { id: '3', employee_no: 'ST 190905', driver_name: 'TEGUH SUSANTO', work_date: '2026-11-03', start_time: '07:00', end_time: '15:00', section: 'Radin' }
  ], eligible);
  assert.equal(val.valid, false);
  assert.equal(val.conflicts.length, 1);
  assert.equal(val.nikWarnings.length, 1);
  assert.equal(val.nikWarnings[0].suggestedNik, 'KT 190905');

  const grid = generateDriverChecksheetGrid([
    { id: '1', employee_no: 'KT 190403', work_date: '2026-11-02', start_time: '07:00', end_time: '18:00', normal_hours: 8, ritase_flag: true, is_holiday: false }
  ]);
  assert.ok(grid.rows[0].cells.includes('R'));

  // Missing checkout anomaly -> resolved as overnight (+1 day) -> included cleanly
  const driverSubset = eligible.filter(d => ['KT 190403', 'KT 021010'].includes(d.employee_no));
  const rawEvents = [
    { id: 'e1', employee_no: 'KT 190403', work_date: '2026-11-02', check_in: '07:00:00', check_out: '20:00:00', source_type: 'mitra_transaksi' },
    { id: 'e2', employee_no: 'KT 021010', work_date: '2026-11-13', check_in: '06:30:00', check_out: '', source_type: 'mitra_transaksi' }
  ];
  const schedules = [
    {
      id: 's1',
      employee_no: 'KT 190403',
      driver_name: 'ACHMAD FAUZI',
      work_date: '2026-11-02',
      section: 'Support',
      activities: [
        { start_time: '07:00', end_time: '12:00', is_until_home: false, activity: 'Antar barang' },
        { start_time: '12:00', end_time: '', is_until_home: true, activity: 'Bantu kirim' }
      ]
    },
    { id: 's2', employee_no: 'KT 021010', driver_name: 'SUGENG PURWANTO', work_date: '2026-11-13', section: 'Outdoor', start_time: '06:30', end_time: '' }
  ];

  const anomalyRec = reconcileDriverSchedulesAndAttendance({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: driverSubset,
    schedules,
    rawEvents,
    reconciliations: [],
    calendarDays: [{ cal_date: '2026-11-10', day_type: 'HOLIDAY', label: 'Hari Pahlawan' }]
  });
  assert.equal(anomalyRec.anomalies.length, 1);
  assert.equal(anomalyRec.anomalies[0].anomalyType, 'MISSING_CHECKOUT');

  // Resolve Sugeng Purwanto overnight 06:30 -> +1 day 01:30 (19 hours total -> 8h normal + 11h raw OT - 1h break = 10h OT)
  const reconciliations = [
    { employee_no: 'KT 021010', work_date: '2026-11-13', checkout_date: '2026-11-14', actual_check_in: '06:30', actual_check_out: '01:30', is_overnight: true, resolved: true, notes: 'Lembur luar kota lewat hari' }
  ];

  // Period 1 (no BPJS) + Kurang Gaji per-dept
  const payrollP1 = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: driverSubset,
    schedules,
    rawEvents,
    reconciliations,
    adjustmentsByPeriod: {
      '2026-11-P1': {
        'KT 190403': { priorShortfall: 50000, bySection: { Support: 50000, Indoor: 0, Outdoor: 0, Radin: 0 } }
      }
    },
    calendarDays: [{ cal_date: '2026-11-10', day_type: 'HOLIDAY', label: 'Hari Pahlawan' }]
  });
  assert.equal(payrollP1.reconciliation.anomalies.length, 0);
  const fauziP1 = payrollP1.summaryRows.find(r => r.employee_no === 'KT 190403');
  const sugengP1 = payrollP1.summaryRows.find(r => r.employee_no === 'KT 021010');
  assert.equal(fauziP1.bpjsDeduction, 0);
  // 5h OT -> 2 blocks (2h + 2h) = 6,000 + 8,000 = 14,000 Ekstra Meal
  assert.equal(fauziP1.ekstraMealPay, 14000);
  assert.equal(fauziP1.grossPay, 147000 + 104000 + 14000 + 50000); // 315,000
  assert.equal(fauziP1.netPay, 315000);
  assert.equal(sugengP1.overtimeHours, 10); // 19h - 8h = 11h OT -> >8 deduct 1h = 10h OT (Rp 234,000)
  assert.equal(sugengP1.overtimePay, 234000);
  assert.equal(sugengP1.ekstraMealPay, 44000); // 10h OT -> 5 blocks = 6k + 8k + 3*10k

  // Ekstra Meal stepped brackets for all employees
  assert.equal(calculateEkstraMeal(1.5), 0);
  assert.equal(calculateEkstraMeal(2), 6000);
  assert.equal(calculateEkstraMeal(4), 14000);
  assert.equal(calculateEkstraMeal(6), 24000);
  assert.equal(calculateEkstraMeal(8), 34000);

  // Summary gross MUST equal sum of Support + Indoor + Outdoor + Radin gross
  const deptGrossSum = ['Support', 'Indoor', 'Outdoor', 'Radin'].reduce((acc, sec) => acc + payrollP1.deptTotals[sec].grossPay, 0);
  assert.equal(deptGrossSum, payrollP1.summaryTotals.grossPay);

  // Time checksheet Sunday yellow + Holiday red marking
  const csSugeng = payrollP1.checksheets.find(c => c.driver.employee_no === 'KT 021010');
  assert.equal(csSugeng.dayMeta.find(d => d.dateStr === '2026-11-08').colorMark, 'yellow');
  assert.equal(csSugeng.dayMeta.find(d => d.dateStr === '2026-11-10').colorMark, 'red');

  // Period 2 applies default BPJS 207,507 automatically
  const payrollP2 = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P2',
    drivers: driverSubset,
    schedules: [],
    rawEvents: []
  });
  assert.equal(payrollP2.summaryRows[0].bpjsDeduction, 207507);

  // Full-month period option (1 - end of month) also applies BPJS deduction
  const fullWin = getDriverPeriodWindow('2026-11', 'FULL');
  assert.equal(fullWin.startDate, '2026-11-01');
  assert.equal(fullWin.endDate, '2026-11-30');
  assert.equal(fullWin.dates.length, 30);
  const payrollFull = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'FULL',
    drivers: driverSubset,
    schedules: [],
    rawEvents: []
  });
  assert.equal(payrollFull.summaryRows[0].bpjsDeduction, 207507);

  // Check buildDriverTimeChecksheetData exports cleanly
  assert.equal(typeof buildDriverTimeChecksheetData, 'function');
  assert.equal(terbilangRupiah(1532500), 'Satu Juta Lima Ratus Tiga Puluh Dua Ribu Lima Ratus Rupiah');
});

test('Stationery aliases, strict non-negative ledger guard, Adjustment notes & reports work properly', () => {
  assert.equal(resolveCanonicalSloc('GUDANG'), 'INVENTORY & GUDANG');
  assert.equal(resolveCanonicalSloc('marketing'), 'MARKETING SERVICE');
  assert.equal(resolveCanonicalSloc('radin'), 'RADIN MITRA LESTARI');

  // Seeds retain all 121 Material Management definitions with stock zeroed & movements cleared
  assert.equal(SEED_STATIONERY_ITEMS.length, 121);
  assert.ok(SEED_STATIONERY_ITEMS.every(x => x.opening_stock === 0 && x.current_stock === 0));
  assert.equal(SEED_STATIONERY_MOVEMENTS.length, 0);

  const baseBinder = SEED_STATIONERY_ITEMS.find(x => x.item_name === 'BINDER CLIP 155');
  const testItems = SEED_STATIONERY_ITEMS.map(x =>
    x.id === baseBinder.id ? { ...x, opening_stock: 2, current_stock: 2 } : x
  );
  const binder155 = testItems.find(x => x.id === baseBinder.id);
  assert.equal(binder155.current_stock, 2);

  // Attempting to take 3 when stock is 2 MUST fail
  assert.throws(() => {
    applyStationeryTransaction({
      items: testItems,
      ledger: [],
      tx: { tx_type: 'OUT', item_id: binder155.id, qty: 3, sloc_raw: 'HR GA' }
    });
  }, /Stok minus diblokir/);

  // Adjustment without notes MUST fail
  assert.throws(() => {
    applyStationeryTransaction({
      items: testItems,
      ledger: [],
      tx: { tx_type: 'ADJUSTMENT', item_id: binder155.id, qty: -1, notes: '' }
    });
  }, /catatan audit/);

  // Valid IN followed by OUT
  const afterIn = applyStationeryTransaction({
    items: testItems,
    ledger: [],
    tx: { tx_type: 'IN', item_id: binder155.id, qty: 5, sloc_raw: 'HR GA', notes: 'PO ATK' }
  });
  assert.equal(afterIn.entry.balance_after, 7);

  const afterOut = applyStationeryTransaction({
    items: afterIn.items,
    ledger: afterIn.ledger,
    tx: { tx_type: 'OUT', item_id: binder155.id, qty: 3, sloc_raw: 'GUDANG', tx_date: '2026-11-15' }
  });
  assert.equal(afterOut.entry.sloc_canonical, 'INVENTORY & GUDANG');
  assert.equal(afterOut.entry.balance_after, 4);

  const rep = buildStationeryReports({ items: afterOut.items, ledger: afterOut.ledger, monthKey: '2026-11' });
  const repItem = rep.itemReports.find(r => r.id === binder155.id);
  assert.equal(repItem.inQty, 5);
  assert.equal(repItem.outQty, 3);
  assert.equal(repItem.closingStock, 4);
  assert.ok(['FAST', 'MEDIUM', 'SLOW', 'DEAD'].includes(repItem.movingClass));
});

test('normalizeOpsSettings enforces immutable safety locks on negative stock and unapproved cuti', () => {
  const s = normalizeOpsSettings({
    stationery: { allowNegativeStock: true, purchaseHorizon: '1m' },
    cuti: { autoConvertPendingToApproved: true, confirmationDaysThreshold: 45 },
    driver: { defaultMonthlyWage: 4000000, workingDayDivisor: 25 }
  });
  assert.equal(s.stationery.allowNegativeStock, false);
  assert.equal(s.cuti.autoConvertPendingToApproved, false);
  assert.equal(s.stationery.purchaseHorizon, '1m');
  assert.equal(s.cuti.confirmationDaysThreshold, 45);
  assert.equal(s.driver.defaultDailyWage, 160000);
  assert.equal(DEFAULT_OPS_SETTINGS.driver.defaultMonthlyWage, 3675000);
});

test('Driver Support/Indoor/Outdoor have independent 3-column signatories (including DIKETAHUI)', () => {
  const customSettings = normalizeOpsSettings({
    driver: {
      signatories: {
        support: { rightName: 'KEPALA SUPPORT BARU', rightTitle: 'MGR SUPPORT' },
        indoor: { rightName: 'KEPALA INDOOR BARU', rightTitle: 'KABAG INDOOR' },
        outdoor: { rightName: 'KEPALA OUTDOOR BARU', rightTitle: 'KADEPT OUTDOOR' }
      }
    }
  });

  assert.equal(customSettings.driver.signatories.support.rightName, 'KEPALA SUPPORT BARU');
  assert.equal(customSettings.driver.signatories.indoor.rightName, 'KEPALA INDOOR BARU');
  assert.equal(customSettings.driver.signatories.outdoor.rightName, 'KEPALA OUTDOOR BARU');

  const payroll = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: getEligibleDrivers(SEED_DRIVERS, customSettings),
    schedules: [],
    rawEvents: [],
    settings: customSettings
  });

  const supHtml = buildDeptPdfSheetHtml('Support', payroll, customSettings);
  const indHtml = buildDeptPdfSheetHtml('Indoor', payroll, customSettings);
  const outHtml = buildDeptPdfSheetHtml('Outdoor', payroll, customSettings);

  assert.ok(supHtml.includes('drv-pdf-footer-3'));
  assert.ok(supHtml.includes('KEPALA SUPPORT BARU'));
  assert.ok(!supHtml.includes('KEPALA INDOOR BARU'));
  assert.ok(indHtml.includes('drv-pdf-footer-3'));
  assert.ok(indHtml.includes('KEPALA INDOOR BARU'));
  assert.ok(outHtml.includes('drv-pdf-footer-3'));
  assert.ok(outHtml.includes('KEPALA OUTDOOR BARU'));
});

test('Staff PA (Pulang Awal) detection, 9-code Report Absensi totals, and Friday-Thursday Rp 10.000 Report Uang Makan', () => {
  assert.deepEqual(STAFF_ATTENDANCE_CODE_ORDER, ['H', 'S', 'I', 'A', 'T', 'PA', 'CT', 'L', 'DS']);
  assert.deepEqual(DEFAULT_STAFF_REPORT_TOTAL_COLUMNS, ['S', 'I', 'A', 'T', 'PA', 'CT', 'L', 'DS']);

  // Early departure >= 1 minute before schedule end -> PA
  const paHit = evaluateStaffDepartureStatus({ checkOutTime: '16:59:00', scheduleEnd: '17:00' });
  const paOk = evaluateStaffDepartureStatus({ checkOutTime: '16:59:30', scheduleEnd: '17:00' });
  const satPa = evaluateStaffDepartureStatus({ checkOutTime: '11:58:00', scheduleEnd: '12:00' });
  assert.equal(paHit.isEarlyLeave, true);
  assert.equal(paOk.isEarlyLeave, false);
  assert.equal(satPa.isEarlyLeave, true);

  // Weekly meal period anchored on any day snaps to Friday -> Thursday
  const mealWin = getWeeklyMealPeriodWindow('2026-11-10'); // Tuesday
  assert.equal(mealWin.startDate, '2026-11-06'); // Friday
  assert.equal(mealWin.endDate, '2026-11-12'); // Thursday
  assert.equal(mealWin.dates.length, 7);

  const ajis = SEED_STAFF_SAMPLES.find(e => e.employee_no === 'ST 130117'); // Pasuruan 07:30-17:00
  const events = [
    // 2026-11-06 Fri: on time + normal out -> H, gets Rp 10,000
    { employee_no: 'ST 130117', work_date: '2026-11-06', check_in: '07:25:00', check_out: '17:05:00', source_type: 'mitra_transaksi' },
    // 2026-11-07 Sat: late 07:35:59 (<6 min) + early out 11:50:00 -> T, Saturday < 15:00 gets Rp 0
    { employee_no: 'ST 130117', work_date: '2026-11-07', check_in: '07:35:59', check_out: '11:50:00', source_type: 'mitra_transaksi' },
    // 2026-11-09 Mon: on-time in + PA out 16:40:00 (>= 15:00) -> PA, gets Rp 10,000
    { employee_no: 'ST 130117', work_date: '2026-11-09', check_in: '07:28:00', check_out: '16:40:00', source_type: 'mitra_transaksi' },
    // 2026-11-10 Tue: late >= 6m 07:36:00 -> T, Rp 0 (no override)
    { employee_no: 'ST 130117', work_date: '2026-11-10', check_in: '07:36:00', check_out: '17:00:00', source_type: 'mitra_transaksi' },
    // 2026-11-11 Wed: late >= 6m 07:45:00 -> T, manual meal allow override -> Rp 10,000
    { employee_no: 'ST 130117', work_date: '2026-11-11', check_in: '07:45:00', check_out: '17:00:00', source_type: 'mitra_transaksi' }
  ];
  const reviews = [
    { employee_no: 'ST 130117', work_date: '2026-11-12', final_code: 'CT', is_confirmed: true }
  ];
  const mealOverrides = [
    { employee_no: 'ST 130117', work_date: '2026-11-11', eligible: true, reason: 'Tugas luar pagi' }
  ];

  const attReport = processStaffAttendancePeriod({
    periodKey: '2026-12', // 2026-11-06..2026-12-05 covers 2026-11-06..12
    employees: [ajis],
    rawEvents: events,
    existingReviews: reviews,
    mealOverrides
  });
  const sum = attReport.summaries[0];
  assert.equal(sum.counts.H, 1);
  assert.equal(sum.counts.T, 3);
  assert.equal(sum.counts.PA, 1);
  assert.equal(sum.counts.CT, 1);
  assert.equal(sum.days.find(d => d.work_date === '2026-11-08').code, 'L'); // Sunday

  const mealReport = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-06',
    employees: [ajis],
    rawEvents: events,
    existingReviews: reviews,
    mealOverrides
  });
  assert.equal(mealReport.dailyAmount, 10000);
  // Eligible days: Nov 6 (H on time + >= 15:00), Nov 9 (PA on time + >= 15:00), Nov 11 (manual allow) = 3 days (Saturday < 15:00 = Rp 0)
  assert.equal(mealReport.rows[0].totalEligibleDays, 3);
  assert.equal(mealReport.rows[0].totalAmount, 30000);

  // Mon-Fri check-out < 15:00 forfeits meal allowance even when on time
  const weekdayForfeit = resolveStaffDayMealEligibility({
    workDate: '2026-11-09',
    attCode: 'PA',
    checkIn: '07:20:00',
    checkOut: '14:55:00',
    arrivalEval: { getsMealAllowance: true }
  });
  assert.equal(weekdayForfeit.eligible, false);
  assert.equal(weekdayForfeit.amount, 0);

  // Saturday check-out >= 15:00 grants Rp 7,500
  const satEligible = resolveStaffDayMealEligibility({
    workDate: '2026-11-07',
    attCode: 'H',
    checkIn: '07:25:00',
    checkOut: '15:00:00'
  });
  assert.equal(satEligible.eligible, true);
  assert.equal(satEligible.amount, 7500);

  // Staff overtime Ekstra Meal triggers when working >= 2h past scheduleEnd
  const staffOtReport = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-06',
    employees: [ajis],
    rawEvents: [
      { employee_no: 'ST 130117', work_date: '2026-11-06', check_in: '07:25:00', check_out: '21:10:00', source_type: 'mitra_transaksi' }
    ]
  });
  const friDay = staffOtReport.rows[0].days.find(d => d.work_date === '2026-11-06');
  assert.equal(friDay.ekstraMealAmount, 14000); // 4h10m OT -> 6000 + 8000
  assert.equal(staffOtReport.rows[0].totalCombinedAmount, 24000);
});

test('Staff selected-date pending counter counts single date instead of full period, and Driver PDF uses Kekurangan Gaji Periode Lalu', () => {
  const sampleStaff = SEED_STAFF_SAMPLES.slice(0, 10);
  const processed = processStaffAttendancePeriod({
    periodKey: '2026-11',
    employees: sampleStaff,
    rawEvents: [
      { employee_no: sampleStaff[0].employee_no, work_date: '2026-11-02', check_in: '07:20:00', check_out: '17:05:00' }
    ],
    calendarDays: [{ cal_date: '2026-11-01', day_type: 'WEEKEND' }]
  });

  const focusDate = resolveDefaultStaffFocusDate({
    windowDates: processed.window.dates,
    dayMeta: processed.dayMeta,
    rawEvents: [{ work_date: '2026-11-02' }]
  });
  assert.equal(focusDate, '2026-11-02');
  const pendingForDay = countPendingStaffForSelectedDate({
    summaries: processed.summaries,
    focusDate
  });
  // 10 employees, 1 punched cleanly -> 9 pending on that single date (NOT 9 * 27 days)
  assert.equal(pendingForDay, 9);

  // Driver report sheet label uses Kekurangan Gaji Periode Lalu
  const payroll = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: getEligibleDrivers(SEED_DRIVERS, DEFAULT_OPS_SETTINGS),
    schedules: [],
    rawEvents: [],
    settings: DEFAULT_OPS_SETTINGS
  });
  const html = buildDeptPdfSheetHtml('Support', payroll, DEFAULT_OPS_SETTINGS);
  assert.ok(html.includes('KEKURANGAN<br>GAJI PERIODE LALU'));
});

test('Stationery multi-item batch input, 5-digit Material/3-digit Dept codes, Report ATK charts, and Purchase Plan Suggestions work accurately', () => {
  // Material 5-digit code & Dept 3-digit code helpers
  assert.equal(normalizeMaterialCode('ATK-007'), '10007');
  assert.equal(generateNextMaterialCode([{ item_code: '10001' }, { item_code: '10121' }]), '10122');
  const normItems = normalizeStationeryItems(SEED_STATIONERY_ITEMS);
  assert.equal(normItems.length, 121);
  assert.ok(normItems.every(it => /^\d{5}$/.test(it.item_code)));
  const pen = normItems.find(it => /BOLPOINT/i.test(it.item_name));
  assert.equal(pen.purchase_unit, 'PACK');

  const normDepts = normalizeStationeryDepartments([]);
  assert.equal(normDepts.length, 15);
  assert.ok(normDepts.every(d => /^\d{3}$/.test(d.dept_code)));
  assert.equal(generateNextDepartmentCode(normDepts), '116');

  // Multi-item batch commit for one date + type + department with optional empty notes
  const itemA = normItems[0];
  const itemB = normItems[1];
  const stocked = applyStationeryBatchTransactions({
    items: normItems,
    ledger: [],
    txDate: '2026-11-05',
    txType: 'IN',
    department: 'HR GA',
    rows: [
      { item_id: itemA.id, qty: 12, notes: '' },
      { item_id: itemB.id, qty: 8, notes: '' }
    ]
  });
  assert.equal(stocked.entries.length, 2);
  assert.equal(stocked.entries[0].reference_no, '');
  assert.equal(stocked.entries[1].notes, '');

  const batchOut = applyStationeryBatchTransactions({
    items: stocked.items,
    ledger: stocked.ledger,
    txDate: '2026-11-10',
    txType: 'OUT',
    department: 'HR GA',
    rows: [
      { item_id: itemA.id, qty: 5, notes: 'Pengambilan rutin' },
      { item_id: itemB.id, qty: 2, notes: '' }
    ]
  });
  assert.equal(batchOut.entries.length, 2);

  // Report ATK: stockPeriodik, deptOutReport, favoriteItems, sliceTopFavoriteItems
  const reports = buildStationeryReports({ items: batchOut.items, ledger: batchOut.ledger, monthKey: '2026-11' });
  const topA = reports.favoriteItems[0];
  assert.equal(topA.id, itemA.id);
  assert.equal(topA.totalOut, 5);
  assert.equal(topA.byDept['HR GA'], 5);
  assert.equal(reports.stockPeriodik.find(r => r.id === itemA.id).inQty, 12);
  assert.equal(reports.stockPeriodik.find(r => r.id === itemA.id).outQty, 5);
  assert.equal(sliceTopFavoriteItems(reports.favoriteItems, 10).length, 10);
  assert.equal(sliceTopFavoriteItems(reports.favoriteItems, 'ALL').length, 121);

  // Chart series share consistent Rank item order and multiple-of-10 Y axis
  const chartData = buildDepartmentUsageChartData({
    favoriteItems: reports.favoriteItems,
    topN: 10,
    scopeMode: 'both',
    scaleMax: 0
  });
  assert.equal(chartData.scaleMax, 10);
  assert.deepEqual(chartData.ticks, [0, 2, 4, 6, 8, 10]);
  assert.equal(chartData.globalSeries.key, 'GLOBAL');
  assert.equal(chartData.globalSeries.bars[0].item_id, itemA.id);
  assert.equal(chartData.departmentSeries[0].bars[0].item_id, itemA.id); // Same Rank #1 order in HR GA chart

  // Purchase Plan Window: Weekly (Sun-Sat), Bi-Weekly (Sun-Sat +13d), Monthly (1st-last of next month)
  const wWin = computeNextPurchasePlanWindow('1w', '2026-11-24'); // Tue Nov 24 -> next Sun Nov 29..Sat Dec 05
  assert.equal(wWin.startDate, '2026-11-29');
  assert.equal(wWin.endDate, '2026-12-05');
  const bwWin = computeNextPurchasePlanWindow('2w', '2026-11-24');
  assert.equal(bwWin.startDate, '2026-11-29');
  assert.equal(bwWin.endDate, '2026-12-12');
  const mWin = computeNextPurchasePlanWindow('1m', '2026-11-24');
  assert.equal(mWin.startDate, '2026-12-01');
  assert.equal(mWin.endDate, '2026-12-31');

  // Purchase Plan Suggestion defaults & manual overrides
  const plan = buildPurchasePlanSuggestions({
    items: batchOut.items,
    ledger: batchOut.ledger,
    purchasePeriod: '1w',
    referenceDate: '2026-11-24',
    manualOverrides: {
      [itemA.id]: { minPurchase: 3, decisionQty: '5' }
    }
  });
  const planRowA = plan.rows.find(r => r.id === itemA.id);
  assert.equal(planRowA.rank, 1);
  assert.equal(planRowA.periodRequirement, Math.ceil(planRowA.periodRequirement));
  assert.equal(planRowA.minStock, planRowA.periodRequirement * 2);
  assert.equal(planRowA.minPurchase, 3);
  assert.equal(planRowA.decisionQty, '5');
  const planRowB = plan.rows.find(r => r.id === itemB.id);
  assert.equal(planRowB.minPurchase, 1);
  assert.equal(planRowB.decisionQty, '');
});

test('ATK Master & Stock Movement spreadsheet import computes chronological IN/OUT balances cleanly and flows into reports', () => {
  // Exact 7-column ATK Master Item & Stock Awal schema including warehouse capacity
  assert.deepEqual(STATIONERY_MASTER_IMPORT_HEADERS, [
    'Kode Material',
    'Nama Item',
    'Satuan',
    'Satuan Pembelian',
    'Konversi (1 Sat Beli =)',
    'Kapasitas Gudang',
    'Saldo Awal'
  ]);
  assert.deepEqual(Object.keys(STATIONERY_MASTER_SAMPLE_ROW), STATIONERY_MASTER_IMPORT_HEADERS);

  // 1. Parse and import Master ATK (Clean Replace) supporting both new 7-col headers and legacy aliases
  const rawMaster = [
    { 'Kode Material': '10001', 'Nama Item': 'BOLPOINT HITAM', 'Satuan': 'PCS', 'Satuan Pembelian': 'PACK', 'Konversi (1 Sat Beli =)': 36, 'Kapasitas Gudang': 250, 'Saldo Awal': 50 },
    { 'Kode Material': '', 'Nama Item': 'KERTAS HVS A4', 'Satuan': 'RIM', 'Satuan Minimal Pembelian': 'RIM', 'Konversi Satuan': 1, 'Saldo Awal': 5 }
  ];
  const parsedMaster = parseStationeryMasterImportRows(rawMaster);
  assert.equal(parsedMaster.errors.length, 0);
  assert.equal(parsedMaster.rows.length, 2);
  assert.equal(parsedMaster.rows[0].opening_stock, 50);
  assert.equal(parsedMaster.rows[0].conversion_qty, 36);
  assert.equal(parsedMaster.rows[0].warehouse_capacity, 250);
  assert.equal(parsedMaster.rows[1].warehouse_capacity, 0);

  const masterRes = importStationeryMasterDataset({
    existingItems: SEED_STATIONERY_ITEMS,
    existingLedger: [{ id: 'old-mv' }],
    parsedRows: parsedMaster.rows,
    replaceExisting: true
  });
  assert.equal(masterRes.items.length, 2);
  assert.equal(masterRes.ledger.length, 0);
  assert.equal(masterRes.items[0].warehouse_capacity, 250);
  assert.equal(masterRes.items[1].item_code, '10002');

  // 2. Parse and import chronological Stock Movements (mix of ISO, DD/MM/YYYY, Excel serial date, existing + new items, auto-seed opening stock)
  const rawMovements = [
    { Tanggal: '15/11/2026', Type: 'Barang Keluar', Departemen: 'PPC INDOOR', Item: 'BOLPOINT HITAM', Qty: 12, Satuan: 'PCS', Keterangan: 'Rutin' },
    { Tanggal: '2026-11-15', Type: 'Barang Masuk', Departemen: 'PURCHASING', Item: 'BOLPOINT HITAM', Qty: 20, Satuan: 'PCS', Keterangan: 'Masuk sama tanggal' },
    { Tanggal: 46331, Type: 'Barang Keluar', Departemen: 'HR GA', Item: 'KERTAS HVS A4', Qty: 8, Satuan: 'RIM', Keterangan: 'Exceeds opening -> auto seed 3' },
    { Tanggal: '2026-11-16', Type: 'OUT', Departemen: 'FINANCE', Item: 'CLIP BINDER NO 155', Qty: 6, Satuan: 'PACK', Keterangan: 'Item baru auto-create' }
  ];
  const parsedMv = parseStationeryMovementImportRows(rawMovements);
  assert.equal(parsedMv.errors.length, 0);
  assert.equal(parsedMv.rows.length, 4);
  // Same-date IN must sort before OUT
  assert.equal(parsedMv.rows[1].tx_date, '2026-11-15');
  assert.equal(parsedMv.rows[1].tx_type, 'IN');
  assert.equal(parsedMv.rows[2].tx_date, '2026-11-15');
  assert.equal(parsedMv.rows[2].tx_type, 'OUT');

  const mvRes = importStationeryMovementsDataset({
    items: masterRes.items,
    existingLedger: [],
    parsedRows: parsedMv.rows,
    replaceLedger: true,
    autoSeedOpeningIfShort: true
  });
  assert.equal(mvRes.importedEntries.length, 4);
  assert.equal(mvRes.createdItemsCount, 1);
  assert.equal(mvRes.autoSeededCount, 2); // KERTAS HVS A4 (+3) & CLIP BINDER (+6)

  const pen = mvRes.items.find(i => i.item_name === 'BOLPOINT HITAM');
  // Opening 50 + IN 20 - OUT 12 = 58
  assert.equal(pen.current_stock, 58);

  const paper = mvRes.items.find(i => i.item_name === 'KERTAS HVS A4');
  // Opening auto-seeded 5+3=8, OUT 8 => closing 0
  assert.equal(paper.opening_stock, 8);
  assert.equal(paper.current_stock, 0);

  // Check downstream reports
  const rep = buildStationeryReports({ items: mvRes.items, ledger: mvRes.ledger, monthKey: '2026-11' });
  assert.equal(rep.totals.totalIn, 20);
  assert.equal(rep.totals.totalOut, 26);
  const favTop = rep.favoriteItems[0];
  assert.equal(favTop.item_name, 'BOLPOINT HITAM');
  assert.equal(favTop.totalOut, 12);

  const chart = buildDepartmentUsageChartData({ favoriteItems: rep.favoriteItems, topN: 10 });
  assert.equal(chart.globalSeries.bars[0].qty, 12);

  const plan = buildPurchasePlanSuggestions({ items: mvRes.items, ledger: mvRes.ledger, purchasePeriod: '1w', referenceDate: '2026-11-24' });
  assert.ok(plan.rows.length >= 2);
  assert.ok(plan.rows[0].deficit >= plan.rows[1].deficit, 'Purchase plan must be sorted by purchase priority deficit descending');
  assert.ok(plan.rows[0].periodRequirement >= 1);
  // Verify Master ATK conversion ('Konversi Satuan') & Purchase Plan convertedDecisionQty
  const rawConvMaster = [
    { 'Kode Material': '10001', 'Nama Item': 'BOLPOINT HITAM', 'Satuan': 'PCS', 'Satuan Minimal Pembelian': 'PACK', 'Konversi Satuan': 36, 'Stock Awal': 0, 'Min Stock': 10 }
  ];
  const parsedConv = parseStationeryMasterImportRows(rawConvMaster);
  assert.equal(parsedConv.errors.length, 0);
  assert.equal(parsedConv.rows[0].conversion_qty, 36);
  const convRes = importStationeryMasterDataset({
    existingItems: [],
    existingLedger: [],
    parsedRows: parsedConv.rows,
    replaceExisting: true
  });
  assert.equal(convRes.items[0].conversion_qty, 36);
  const convPlan = buildPurchasePlanSuggestions({
    items: convRes.items,
    ledger: [],
    purchasePeriod: '1w',
    referenceDate: '2026-11-24',
    manualOverrides: {
      [convRes.items[0].id]: { minPurchase: 1, decisionQty: '2' }
    }
  });
  assert.equal(convPlan.rows[0].conversionQty, 36);
  assert.equal(convPlan.rows[0].convertedDecisionQty, 72);
});

test('Cache worker and HTML entrypoints stay synchronized on build 20261124-hrga-workspace-22 without cache-first JS traps', () => {
  const swText = fs.readFileSync('sw.js', 'utf8');
  const htmlText = fs.readFileSync('index.html', 'utf8');
  const cacheText = fs.readFileSync('assets/js/cache.js', 'utf8');
  assert.ok(swText.includes("const BUILD = '20261124-hrga-workspace-22';"));
  assert.ok(htmlText.includes("const BUILD = '20261124-hrga-workspace-22';"));
  assert.ok(cacheText.includes("APP_BUILD = '20261124-hrga-workspace-22';"));
  assert.ok(!swText.includes('isImmutableVersioned'), 'sw.js must not cache-first JS/CSS files');
});

test('Flexible Uang Makan rules and per-person standing exceptions work accurately across day types and Ekstra Meal OT', () => {
  const baseAtt = DEFAULT_OPS_SETTINGS.attendance;

  // Master toggle disables all meal allowances
  const disabledRes = resolveStaffDayMealEligibility({
    workDate: '2026-11-04',
    checkIn: '07:20:00',
    checkOut: '16:30:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, mealAllowanceEnabled: false } }
  });
  assert.equal(disabledRes.eligible, false);
  assert.equal(disabledRes.amount, 0);

  // Holiday work meal enabled grants configured holiday rate
  const holMeal = resolveStaffDayMealEligibility({
    workDate: '2026-11-10',
    isOffDay: true,
    checkIn: '07:25:00',
    checkOut: '15:00:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, holidayMealEnabled: true, holidayMealAmount: 15000 } }
  });
  assert.equal(holMeal.eligible, true);
  assert.equal(holMeal.amount, 15000);

  // Early leave forfeit can be toggled off flexibly
  const earlyDepEval = evaluateStaffDepartureStatus({
    checkOutTime: '15:30:00',
    scheduleEnd: '16:00',
    workDate: '2026-11-04',
    settings: { attendance: { ...baseAtt, earlyLeaveMealForfeitEnabled: false } }
  });
  assert.equal(earlyDepEval.isEarlyLeave, true);
  const earlyAllowed = resolveStaffDayMealEligibility({
    workDate: '2026-11-04',
    checkIn: '07:20:00',
    checkOut: '15:30:00',
    departureEval: earlyDepEval,
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, earlyLeaveMealForfeitEnabled: false } }
  });
  assert.equal(earlyAllowed.eligible, true);
  assert.equal(earlyAllowed.amount, 10000);

  // Saturday cutoff requirement can be disabled, OR Saturday meal disabled entirely
  const satNoCutoff = resolveStaffDayMealEligibility({
    workDate: '2026-11-07',
    checkIn: '07:20:00',
    checkOut: '12:30:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, saturdayMealRequireCutoff: false } }
  });
  assert.equal(satNoCutoff.eligible, true);
  assert.equal(satNoCutoff.amount, 7500);

  const satOff = resolveStaffDayMealEligibility({
    workDate: '2026-11-07',
    checkIn: '07:20:00',
    checkOut: '15:30:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, saturdayMealEnabled: false } }
  });
  assert.equal(satOff.eligible, false);
  assert.equal(satOff.amount, 0);

  // Standing per-person exceptions: 'none' (excluded) and 'custom_amount' (different weekday/Saturday rate)
  const flexSettings = normalizeOpsSettings({
    attendance: {
      ekstraMealMinHours: 3,
      mealExceptions: [
        { employeeNo: 'ST 9001', fullName: 'NO MEAL PERSON', mode: 'none', includeEkstraMeal: false, reason: 'Catering khusus' },
        { employeeNo: 'ST 9002', fullName: 'VIP MEAL PERSON', mode: 'custom_amount', weekdayAmount: 25000, saturdayAmount: 20000, includeEkstraMeal: true, reason: 'Tarif lapangan' }
      ]
    }
  });

  const excludedStaff = { id: 'e-exc1', employee_no: 'ST 9001', full_name: 'NO MEAL PERSON', department: 'STAFF', home_base: 'PASURUAN', employment_status: 'TETAP' };
  const customStaff = { id: 'e-exc2', employee_no: 'ST 9002', full_name: 'VIP MEAL PERSON', department: 'STAFF', home_base: 'PASURUAN', employment_status: 'TETAP' };

  // Friday 2026-11-06 -> Thursday 2026-11-12 weekly window (includes Saturday 2026-11-07)
  const report = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-06',
    employees: [excludedStaff, customStaff],
    rawEvents: [
      { employee_no: 'ST 9001', work_date: '2026-11-06', check_in: '07:20:00', check_out: '19:30:00' },
      { employee_no: 'ST 9002', work_date: '2026-11-06', check_in: '07:20:00', check_out: '19:30:00' },
      { employee_no: 'ST 9002', work_date: '2026-11-07', check_in: '07:20:00', check_out: '15:30:00' }
    ],
    settings: flexSettings
  });

  const rowExcluded = report.rows.find(r => r.employee_no === 'ST 9001');
  const rowCustom = report.rows.find(r => r.employee_no === 'ST 9002');
  assert.equal(rowExcluded.totalEligibleDays, 0);
  assert.equal(rowExcluded.totalAmount, 0);
  assert.equal(rowExcluded.totalEkstraMealAmount, 0);
  assert.equal(rowCustom.totalEligibleDays, 2);
  assert.equal(rowCustom.totalAmount, 45000); // 25,000 Friday + 20,000 Saturday
  assert.equal(rowCustom.totalEkstraMealAmount, 6000); // 16:00 -> 19:30 = 3.5h >= min 3h (default 6,000 / block)

  // Ekstra Meal threshold configurable
  assert.equal(calculateEkstraMeal(2.5, { ekstraMealMinHours: 3 }), 0);
  assert.equal(calculateEkstraMeal(3, { ekstraMealMinHours: 3 }), 6000);
  assert.equal(calculateEkstraMeal(4, { ekstraMealEnabled: false }), 0);
});

test('Driver Salary Report printout wraps SUMMARY and section labels in yellow stabilo highlight', () => {
  const payroll = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: getEligibleDrivers(SEED_DRIVERS, DEFAULT_OPS_SETTINGS),
    schedules: [],
    rawEvents: [],
    settings: DEFAULT_OPS_SETTINGS
  });

  const deptHtml = buildDeptPdfSheetHtml('Indoor', payroll, DEFAULT_OPS_SETTINGS);
  assert.ok(deptHtml.includes('<span class="drv-section-highlight" style="background:#ffff00 !important">INDOOR</span>'));

  const sumHtml = buildSummaryPdfSheetHtml(payroll, DEFAULT_OPS_SETTINGS);
  assert.ok(sumHtml.includes('<span class="drv-section-highlight" style="background:#ffff00 !important">SUMMARY</span>'));

  const customHighlightSettings = normalizeOpsSettings({ driver: { sectionHighlightColor: '#fde047' } });
  const customHtml = buildDeptPdfSheetHtml('Support', payroll, customHighlightSettings);
  assert.ok(customHtml.includes('<span class="drv-section-highlight" style="background:#fde047 !important">SUPPORT</span>'));
});

test('ATK Plan Purchase Requisition frequency classification, non-zero + manual rows, draft headers, and 2-part print split', () => {
  // Default rank frequency tiers: 1-10 Very Fast, 11-30 Fast, 31-50 Slow, 51+ Very Slow
  assert.equal(classifyPurchasePlanFrequency(1), 'Very Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(10), 'Very Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(11), 'Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(30), 'Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(31), 'Slow Moving');
  assert.equal(classifyPurchasePlanFrequency(50), 'Slow Moving');
  assert.equal(classifyPurchasePlanFrequency(51), 'Very Slow Moving');

  // Configurable rank cutoffs and labels
  const customStk = normalizeOpsSettings({
    stationery: {
      frequencyTiers: {
        veryFastMaxRank: 5,
        veryFastLabel: 'Ultra Fast',
        fastMaxRank: 15,
        fastLabel: 'Regular Fast'
      }
    }
  }).stationery;
  assert.equal(classifyPurchasePlanFrequency(5, customStk), 'Ultra Fast');
  assert.equal(classifyPurchasePlanFrequency(6, customStk), 'Regular Fast');

  // Non-zero suggestion filtering + manual item addition
  const baseRows = [
    { id: 'i1', rank: 1, item_code: '10001', item_name: 'KERTAS A4', unit: 'RIM', purchase_unit: 'RIM', conversion_qty: 1, current_stock: 2, periodRequirement: 8, minStock: 16, deficit: 14, minPurchase: 1, decisionQty: '14', convertedDecisionQty: 14 },
    { id: 'i2', rank: 14, item_code: '10002', item_name: 'BOLPOINT HITAM', unit: 'PCS', purchase_unit: 'PACK', conversion_qty: 12, current_stock: 24, periodRequirement: 6, minStock: 12, deficit: 0, minPurchase: 1, decisionQty: '', convertedDecisionQty: 0 },
    { id: 'i3', rank: 52, item_code: '10003', item_name: 'MAP PLASTIK', unit: 'PCS', purchase_unit: 'PCS', conversion_qty: 1, current_stock: 20, periodRequirement: 0, minStock: 0, deficit: 0, minPurchase: 1, decisionQty: '', convertedDecisionQty: 0 }
  ];

  const reqOnlyNonZero = buildPurchaseRequisitionWorkspaceRows({ planRows: baseRows, manualItemIds: [] });
  assert.deepEqual(reqOnlyNonZero.rows.map(r => r.id), ['i1', 'i2']);
  assert.deepEqual(reqOnlyNonZero.availableToAdd.map(r => r.id), ['i3']);

  const reqWithManual = buildPurchaseRequisitionWorkspaceRows({ planRows: baseRows, manualItemIds: ['i3'] });
  assert.deepEqual(reqWithManual.rows.map(r => r.id), ['i1', 'i2', 'i3']);
  assert.equal(reqWithManual.rows[2].isManualAdded, true);

  // Draft code sequence increment
  assert.equal(buildNextPrDraftCode([], 'PR-ATK', '2026-11-25'), 'PR-ATK-202611-001');
  assert.equal(
    buildNextPrDraftCode([{ draftCode: 'PR-ATK-202611-001' }, { draftCode: 'PR-ATK-202611-004' }], 'PR-ATK', '2026-11-25'),
    'PR-ATK-202611-005'
  );

  // Print dataset splits Page 1 (strictly Purchase Qty Decision > 0) vs Lampiran (all non-zero + manual rows)
  const annotatedRows = reqWithManual.rows.map((r, idx) => ({
    ...r,
    purchaseUnit: r.purchase_unit,
    frequency: classifyPurchasePlanFrequency(r.rank),
    note: idx === 0 ? 'Stok habis awal bulan' : ''
  }));
  const printData = buildPurchaseRequisitionPrintData({
    reqRows: annotatedRows,
    stationerySettings: DEFAULT_OPS_SETTINGS.stationery,
    draft: {
      draftCode: 'PR-ATK-202611-001',
      title: 'Pengadaan Mingguan',
      docDate: '2026-11-25',
      preparedBy: { name: 'Ayuk Nur Khotifah', title: 'HR & GA Admin' },
      approvedBy: { name: 'Samsul Hariyadi', title: 'HR & GA Manager' }
    }
  });
  assert.equal(printData.purchaseItems.length, 1);
  assert.equal(printData.purchaseItems[0].item_code, '10001');
  assert.equal(printData.purchaseItems[0].currentStock, 2);
  assert.equal(printData.purchaseItems[0].baseUnit, 'RIM');
  assert.equal(printData.purchaseItems[0].purchaseQty, 14);
  assert.equal(printData.attachmentItems.length, 3);
  assert.equal(printData.attachmentItems[0].note, 'Stok habis awal bulan');
  assert.equal(printData.meta.signatureLayout, 'columns');
  assert.equal(printData.meta.preparedBy.name, 'Ayuk Nur Khotifah');
  assert.equal(printData.meta.approvedBy.name, 'Samsul Hariyadi');
});

test('PR Frequency uses global Rank (favRank) rather than deficit urgency Priority, and UI/Print/Settings contracts hold', () => {
  // Build 55 items: item_01 is heavily used (favRank #1) with ample stock -> low deficit priority;
  // item_55 is rarely used (favRank #55) with 0 stock -> high deficit priority (#1 when sorted by deficit)
  const items = Array.from({ length: 55 }, (_, i) => ({
    id: `stk-${i + 1}`,
    item_code: String(10001 + i),
    item_name: `ATK ITEM ${String(i + 1).padStart(2, '0')}`,
    unit: 'PCS',
    purchase_unit: 'PCS',
    conversion_qty: 1,
    opening_stock: i === 54 ? 0 : 1000,
    current_stock: i === 54 ? 0 : 1000
  }));

  const ledger = [
    // Item 1 used 200 times -> Rank #1 globally, ample stock 1000 -> deficit 0
    { item_id: 'stk-1', tx_type: 'OUT', tx_date: '2026-11-05', qty: 200, sloc_canonical: 'HR GA' },
    // Items 2..54 used decreasing amounts 150..98, ample stock 1000 -> deficit 0
    ...Array.from({ length: 53 }, (_, k) => ({
      item_id: `stk-${k + 2}`,
      tx_type: 'OUT',
      tx_date: '2026-11-05',
      qty: 150 - k,
      sloc_canonical: 'HR GA'
    })),
    // Item 55 used 10 times -> Rank #55 globally, 0 stock -> deficit > 0 -> Priority #1
    { item_id: 'stk-55', tx_type: 'OUT', tx_date: '2026-11-05', qty: 10, sloc_canonical: 'HR GA' }
  ];

  const plan = buildPurchasePlanSuggestions({
    items,
    ledger,
    purchasePeriod: '1w',
    referenceDate: '2026-11-24'
  });

  const prio1Row = plan.rows[0];
  assert.equal(prio1Row.id, 'stk-55');
  assert.equal(prio1Row.priority, 1);
  assert.equal(prio1Row.favRank, 55);
  assert.equal(prio1Row.frequency, 'Very Slow Moving');

  const topUsageRow = plan.rows.find(r => r.id === 'stk-1');
  assert.equal(topUsageRow.favRank, 1);
  assert.ok(topUsageRow.priority > 1);
  assert.equal(topUsageRow.frequency, 'Very Fast Moving');

  // Verify Dashboard removes Needs Attention panel while restoring crisp light workspace and keeping Dashboard hero/cards non-bright with eye-catching attention indicators
  const adminText = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(!adminText.includes('dashboard-attention-panel'), 'Needs Attention panel must be removed from Dashboard');
  assert.ok(!adminText.includes('Needs Attention'), 'Needs Attention heading must be removed from Dashboard');

  const cssText = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(!cssText.includes('color-scheme: dark;'), 'Workspace shell must keep crisp light theme');
  assert.ok(cssText.includes('.dash-module-box.has-attention') && cssText.includes('.dash-module-att-badge'), 'Dashboard cards must style high-visibility attention indicators');
  assert.ok(cssText.includes('.icon-btn.print-doc-btn-lit'), 'Application Print buttons must include illuminated styling');

  // Verify Plan PR UI has only 3 streamlined controls, Current Stock after Nama Item, and 2-column signatures
  const opsViewsText = fs.readFileSync('assets/js/ops-views.js', 'utf8');
  assert.ok(opsViewsText.includes('atk-pr-controls-grid'), 'Plan PR must use compact 3-control grid');
  assert.ok(!opsViewsText.includes('id="pr-prep-name"'), 'Signatory configuration must live in System Settings, not inside Plan PR');
  assert.ok(!opsViewsText.includes('id="pr-draft-code"'), 'Draft config inputs must not clutter Plan PR workspace');
  assert.ok(opsViewsText.includes("renderSigSelector('sig-pr-l'") && opsViewsText.includes("renderSigSelector('sig-pr-r'"), 'System Settings must host 2-column PR signatories');
  assert.match(
    opsViewsText,
    /Priority<\/th>\s*<th[^>]*>Nama Item<\/th>\s*<th[^>]*>Stok Saat ini<\/th>\s*<th[^>]*>\$\{esc\(plan\.window\.requirementColumnLabel\)\}<\/th>\s*<th[^>]*>Stok Minimal<\/th>\s*<th[^>]*>Kapasitas Gudang<\/th>\s*<th[^>]*>Satuan<\/th>\s*<th[^>]*>Saran Pembelian \(Qty\)<\/th>\s*<th[^>]*>Satuan Pembelian<\/th>\s*<th[^>]*>Keterangan<\/th>\s*<th[^>]*>Keputusan Pembelian<\/th>\s*<th[^>]*>Satuan<\/th>/,
    'Plan PR table must align with Purchase Plan Suggestion columns plus Keputusan Pembelian and Satuan'
  );
  assert.ok(!opsViewsText.includes('atk-pr-sig-stacked'), 'PR print signatures must always sit side-by-side (Left Dibuat oleh, Right Menyetujui)');
});

test('Dashboard renders 6 module boxes and supports Lead Register & Invited Edit/Delete plus lit Application Print buttons', async () => {
  const adminText = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminText.includes('dash_recruitment_grads_1795673203042.jpg'));
  assert.ok(adminText.includes('dash_pkwt_contracts_1795673205288.jpg'));
  assert.ok(adminText.includes('dash_staff_bright_1795673204438.jpg'));
  assert.ok(adminText.includes('dash_drivers_bus_park_1795673204702.jpg'));
  assert.ok(adminText.includes('dash_vehicle_supercar_1795673204825.jpg'));
  assert.ok(adminText.includes('dash_atk_stationery_1795673206455.jpg'));
  assert.ok(adminText.includes("targetView: 'contracts'"));
  assert.ok(adminText.includes("targetView: 'stationeryReports'"));
  assert.ok(!adminText.includes('dash-pulse-strip') && !adminText.includes('Active Workforce'), 'Operational snapshot strip must be removed from Dashboard');
  assert.ok(adminText.includes('dash-module-glass'), 'Dashboard must render glass module cards');

  // Lead Register must include Actions column with Edit & Delete controls (and never Remarks)
  assert.ok(adminText.includes('data-stage1-edit=') && adminText.includes('data-stage1-delete='), 'Lead Register must render Edit and Delete actions');
  assert.ok(adminText.includes('openStage1LeadModal'), 'Lead Register Edit must open openStage1LeadModal');

  // Invited must render Edit & Delete for every row (manual and auto-derived)
  assert.ok(adminText.includes('data-inv-edit="${esc(row.rowKey)}"') && adminText.includes('data-inv-delete="${esc(row.rowKey)}"'), 'Invited rows must always provide Edit and Delete actions');

  // Application Print Documents button must carry illuminated class synced with Stage pill tone
  assert.ok(adminText.includes('class="icon-btn print-doc-btn-lit ${esc(progress.tone || \'blue\')}"'), 'Application Print Documents button must carry lit stage-matched class');

  // Verify buildInvitedCandidatesViewRows honors dismissedKeys cleanly
  const { buildInvitedCandidatesViewRows } = await import('../assets/js/workspace-logic.js');
  const rows = buildInvitedCandidatesViewRows({
    manualInvites: [],
    applicants: [
      { id: 'a1', full_name: 'Candidate One', position: 'CNC', stage: 'hired', created_at: '2026-11-20T00:00:00Z' },
      { id: 'a2', full_name: 'Candidate Two', position: 'Spray', stage: 'application_submitted', created_at: '2026-11-21T00:00:00Z' }
    ],
    stage1Leads: [
      { id: 's1', full_name: 'Lead One', position: 'Las', source: 'Jobstreet', created_at: '2026-11-22T00:00:00Z' }
    ],
    dismissedKeys: ['app:a1', 'stage1:s1']
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rowKey, 'app:a2');
});

test('Driver schedule import parser & department-separated meal report + print-only Global', async () => {
  const { buildDriverReferenceRows, parseDriverScheduleImportRows } = await import('../assets/js/driver-logic.js');
  const { processStaffMealAllowanceReport, groupMealReportByDepartment } = await import('../assets/js/attendance-logic.js');

  const employees = [
    { id: 'emp-drv-1', employee_no: 'DRV-001', full_name: 'Samsul Hadi', department: 'GA', position: 'SOPIR', status: 'Active' },
    { id: 'emp-s1', employee_no: 'STF-001', full_name: 'Rina Sari', department: 'Produksi', position: 'Operator', status: 'Active' },
    { id: 'emp-s2', employee_no: 'STF-002', full_name: 'Budianto', department: 'Warehouse', position: 'Admin', status: 'Active' },
    { id: 'emp-s3', employee_no: 'STF-003', full_name: 'Noname', department: '', position: 'Helper', status: 'Active' }
  ];

  const driverRefs = buildDriverReferenceRows(employees, { activeDrivers: [] });
  assert.ok(driverRefs.some(r => r.Nama_Driver === 'Samsul Hadi' && r.NIK === 'DRV-001'));

  const { rows: parsedSchedules, errors } = parseDriverScheduleImportRows([
    {
      Tanggal: '2026-11-24',
      NIK: 'DRV-001',
      Departemen: 'indoor',
      Kegiatan: 'Antar Direksi ke Surabaya',
      Jam_Mulai: '08:00',
      Jam_Selesai: '12:30',
      Sampai_Pulang: 'Ya',
      Catatan: 'Rapat Klien'
    },
    {
      Tanggal: '2026-11-24',
      Nama_Driver: 'Samsul Hadi',
      Departemen: 'Indoor',
      Kegiatan: 'Jemput Tamu Bandara',
      Jam_Mulai: '13:30',
      Jam_Selesai: '16:00',
      Sampai_Pulang: 'Tidak',
      Catatan: ''
    }
  ], employees, { activeDrivers: [] });

  assert.equal(errors.length, 0);
  assert.equal(parsedSchedules.length, 1);
  assert.equal(parsedSchedules[0].employee_no, 'DRV-001');
  assert.equal(parsedSchedules[0].section, 'Indoor');
  assert.equal(parsedSchedules[0].activities.length, 2);
  assert.equal(parsedSchedules[0].activities[0].is_until_home, true);
  assert.equal(parsedSchedules[0].activities[1].is_until_home, false);

  const rawEvents = [
    { employee_no: 'STF-001', work_date: '2026-11-02', check_in: '07:20:00', check_out: '19:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'STF-002', work_date: '2026-11-02', check_in: '07:25:00', check_out: '17:00:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'STF-003', work_date: '2026-11-02', check_in: '07:25:00', check_out: '17:00:00', source_type: 'presensi', source_status: 'H' }
  ];
  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-05',
    employees: employees.slice(1),
    rawEvents
  });
  const grouped = groupMealReportByDepartment(mealRep);
  assert.equal(grouped.departments.length, 3);
  assert.equal(grouped.departments[0].department, 'PRODUKSI');
  assert.equal(grouped.departments[1].department, 'WAREHOUSE');
  assert.equal(grouped.departments[2].department, 'TANPA DEPARTEMEN');
  assert.ok(grouped.global.grandTotalCombinedAmount > 0);
  assert.equal(
    grouped.departments.reduce((s, d) => s + d.totalCombinedAmount, 0),
    grouped.global.grandTotalCombinedAmount
  );

  // Check UI separation: screen renders stf-meal-dept-card without global screen table; Global is print-only
  const opsViewsText = fs.readFileSync('assets/js/ops-views.js', 'utf8');
  const adminJsText = fs.readFileSync('assets/js/admin.js', 'utf8');
  const indexHtmlText = fs.readFileSync('index.html', 'utf8');
  assert.ok(opsViewsText.includes('stf-meal-dept-card'), 'Meal screen view must separate tables by department');
  assert.ok(opsViewsText.includes('ops-srep-print-global'), 'Global meal report must be available via Print Global action');
  assert.ok(!opsViewsText.includes('ops-ds-import-bar'), 'Driver Schedule inline import must be removed from operational view');
  assert.ok(adminJsText.includes('import-ds-submit'), 'Driver Schedule import must live in System Settings -> Data Import');

  const accessGroupSlice = indexHtmlText.slice(indexHtmlText.indexOf('id="group-access"'));
  const stationeryGroupSlice = indexHtmlText.slice(indexHtmlText.indexOf('id="group-stationery"'), indexHtmlText.indexOf('id="group-access"'));
  assert.ok(accessGroupSlice.includes('data-view="stationeryMaterials"'), 'Material Management must live under SYSTEM SETTINGS');
  assert.ok(!stationeryGroupSlice.includes('data-view="stationeryMaterials"'), 'Material Management must not remain under Stationery & ATK');
});

test('Purchase plan applies 1.5x rounded multiplier for Fast/Very Fast Moving items and respects warehouse capacity limits', () => {
  const customItems = normalizeStationeryItems([
    { id: 'vf-cap', item_code: '10001', item_name: 'ITEM VERY FAST CAPPED', unit: 'PCS', purchase_unit: 'PACK', conversion_qty: 10, current_stock: 15, warehouse_capacity: 25 },
    { id: 'fm-uncap', item_code: '10002', item_name: 'ITEM FAST UNLIMITED', unit: 'PCS', purchase_unit: 'PCS', conversion_qty: 1, current_stock: 0, warehouse_capacity: 0 },
    { id: 'sm-slow', item_code: '10003', item_name: 'ITEM SLOW', unit: 'PCS', purchase_unit: 'PCS', conversion_qty: 1, current_stock: 0, warehouse_capacity: 0 }
  ]);
  // 1 month = 30 observedDays, 1w period = 7 days
  // vf-cap: out 22 -> avgDaily=22/30 -> ceil(22/30 * 7) = ceil(5.13)=6 -> 1.5x rounded = 9; minStock raw = 18; warehouseCapacity=25 -> minStock=18, currentStock=15, remainingCap=10 -> deficit=3
  // Suppose current_stock=20 -> remainingCap=5, rawMinStock=18 -> deficit=0. Let's make out=60 -> base=14 -> 1.5x=21 -> rawMin=42 capped to 25; current=15, deficit capped to remainingCap=10!
  const ledger = [
    { id: 'm1', item_id: 'vf-cap', tx_type: 'OUT', qty: 60, sloc: 'HR GA', tx_date: '2026-11-05' },
    { id: 'm2', item_id: 'fm-uncap', tx_type: 'OUT', qty: 20, sloc: 'HR GA', tx_date: '2026-11-06' }, // ceil(20/30*7)=ceil(4.66)=5 -> round(5*1.5)=8 (rank 2 -> Very Fast / Fast)
    { id: 'm3', item_id: 'sm-slow', tx_type: 'OUT', qty: 20, sloc: 'FINANCE', tx_date: '2026-11-07' } // rank 3 -> set fastMaxRank: 2 so rank 3 is Slow Moving -> multiplier 1x -> 5
  ];

  const customSettings = {
    stationery: {
      frequencyTiers: {
        veryFastMaxRank: 1,
        fastMaxRank: 2,
        slowMaxRank: 5
      }
    }
  };

  const plan = buildPurchasePlanSuggestions({
    items: customItems,
    ledger,
    purchasePeriod: '1w',
    referenceDate: '2026-11-24',
    settings: customSettings,
    manualOverrides: {
      'vf-cap': { decisionQty: '2' } // 2 PACK * 10 = 20 PCS; 15 + 20 = 35 > warehouseCapacity 25 => exceedsCapacity: true
    }
  });

  const rowVf = plan.rows.find(r => r.id === 'vf-cap');
  assert.equal(rowVf.basePeriodRequirement, 14);
  assert.equal(rowVf.frequencyMultiplier, 1.5);
  assert.equal(rowVf.periodRequirement, 21); // round(14 * 1.5) = 21 <= 25
  assert.equal(rowVf.minStock, 25); // 21*2=42 capped at warehouseCapacity 25
  assert.equal(rowVf.remainingCapacity, 10); // 25 - 15
  assert.equal(rowVf.deficit, 10); // never causes currentStock + deficit > 25
  assert.equal(rowVf.exceedsCapacity, true);

  const rowFast = plan.rows.find(r => r.id === 'fm-uncap');
  assert.equal(rowFast.basePeriodRequirement, 5);
  assert.equal(rowFast.frequencyMultiplier, 1.5);
  assert.equal(rowFast.periodRequirement, Math.round(5 * 1.5)); // 8
  assert.equal(rowFast.minStock, 16);

  const rowSlow = plan.rows.find(r => r.id === 'sm-slow');
  assert.equal(rowSlow.basePeriodRequirement, 5);
  assert.equal(rowSlow.frequencyMultiplier, 1);
  assert.equal(rowSlow.periodRequirement, 5);
  assert.equal(rowSlow.minStock, 10);

  const prWs = buildPurchaseRequisitionWorkspaceRows({
    planRows: plan.rows,
    rowOverrides: { 'vf-cap': { decisionQty: '2' } }
  });
  const prVf = prWs.rows.find(r => r.id === 'vf-cap');
  assert.equal(prVf.warehouseCapacity, 25);
  assert.equal(prVf.exceedsCapacity, true);
});

test('Global Uang Makan print renders single sheet with simple department separators and single bottom TTD', () => {
  const employees = [
    { id: 's1', employee_no: 'ST 101', full_name: 'Ani Produksi', department: 'Produksi', position: 'Operator', status: 'Active' },
    { id: 's2', employee_no: 'ST 102', full_name: 'Budi Warehouse', department: 'Warehouse', position: 'Admin', status: 'Active' },
    { id: 's3', employee_no: 'ST 103', full_name: 'Cici Finance', department: 'Finance', position: 'Staff', status: 'Active' }
  ];
  const rawEvents = [
    { employee_no: 'ST 101', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'ST 102', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'ST 103', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' }
  ];
  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-05',
    employees,
    rawEvents
  });
  const groupedMeal = groupMealReportByDepartment(mealRep);
  const html = buildStaffMealGlobalPrintSheetHtml({
    mealRep,
    groupedMeal,
    settings: DEFAULT_OPS_SETTINGS
  });

  // Only one outer sheet and one signature footer at the very bottom
  assert.equal(html.match(/class="stf-pdf-sheet/g)?.length, 1);
  assert.equal(html.match(/class="drv-pdf-footer"/g)?.length, 1);

  // Department separators rendered in sorted order with gap separators between departments
  assert.equal(html.match(/class="stf-print-dept-sep"/g)?.length, 3);
  assert.equal(html.match(/class="stf-print-dept-gap"/g)?.length, 2);
  const financeIdx = html.indexOf('DEPARTEMEN: FINANCE');
  const produksiIdx = html.indexOf('DEPARTEMEN: PRODUKSI');
  const warehouseIdx = html.indexOf('DEPARTEMEN: WAREHOUSE');
  const grandTotalIdx = html.indexOf('GRAND TOTAL (GLOBAL)');
  const footerIdx = html.indexOf('class="drv-pdf-footer"');
  assert.ok(financeIdx > 0 && produksiIdx > financeIdx && warehouseIdx > produksiIdx);
  assert.ok(grandTotalIdx > warehouseIdx && footerIdx > grandTotalIdx, 'TTD footer must sit at the very bottom after GRAND TOTAL');
});

test('Server cold-start optimization pre-warms asset cache with gzip/br compression, ETags, 304 support, no-stale JS/CSS headers, and live /api/version', async () => {
  const { createApp, BASE_BUILD } = await import('../server.js');
  const http = await import('node:http');
  const { app, assetCache } = createApp({ warmOnStart: true });
  assert.ok(assetCache.cache.size >= 20, 'Core JS/CSS/HTML assets must be pre-warmed in RAM');

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const healthRes = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.ok(healthJson.assetVersion.startsWith(BASE_BUILD));

    const verRes = await fetch(`${baseUrl}/api/version`);
    assert.equal(verRes.status, 200);
    assert.match(verRes.headers.get('cache-control') || '', /no-store/);
    const verJson = await verRes.json();
    assert.equal(verJson.ok, true);
    assert.equal(verJson.build, BASE_BUILD);
    assert.ok(verJson.assetVersion && verJson.assetVersion !== BASE_BUILD, 'assetVersion must include dynamic content/mtime hash');

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('cache-control') || '', /no-store/);
    const htmlBody = await htmlRes.text();
    assert.ok(htmlBody.includes(verJson.assetVersion), 'Served index.html must automatically stamp live assetVersion');

    const jsRes = await fetch(`${baseUrl}/assets/js/admin.js?v=${verJson.assetVersion}`, {
      headers: { 'Accept-Encoding': 'gzip' }
    });
    assert.equal(jsRes.status, 200);
    assert.ok(jsRes.headers.get('etag'), 'JS responses must include ETag');
    const jsCacheHeader = jsRes.headers.get('cache-control') || '';
    assert.match(jsCacheHeader, /no-cache/);
    assert.match(jsCacheHeader, /must-revalidate/);
    assert.doesNotMatch(jsCacheHeader, /max-age=300|stale-while-revalidate/);

    const etag = jsRes.headers.get('etag');
    const notModifiedRes = await fetch(`${baseUrl}/assets/js/admin.js?v=${verJson.assetVersion}`, {
      headers: { 'If-None-Match': etag }
    });
    assert.equal(notModifiedRes.status, 304);

    const freshRes = await fetch(`${baseUrl}/assets/js/admin.js?_fresh=12345`, {
      headers: { 'If-None-Match': etag }
    });
    assert.equal(freshRes.status, 200, '_fresh requests must bypass 304 and return fresh payload');
    assert.match(freshRes.headers.get('cache-control') || '', /no-store/);

    const xlsxRes = await fetch(`${baseUrl}/vendor/xlsx.mjs`);
    assert.equal(xlsxRes.status, 200);
    assert.match(xlsxRes.headers.get('cache-control') || '', /max-age=604800/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Lead Register Q&A helper extracts dynamic questions & answers and wires Stage 1 row-click modal', async () => {
  const { buildLeadRegisterQaItems } = await import('../assets/js/workspace-logic.js');
  const { pairs, scoreSummary } = buildLeadRegisterQaItems({
    full_name: 'Rizky Pratama',
    position: 'Operator CNC',
    source: 'Jobstreet',
    city: 'Pasuruan',
    district: 'Beji',
    whatsapp: '08123456789',
    experience_years: '4',
    experience_details: {
      q_skill_custom: 'Bisa baca gambar teknik 2D/3D',
      _scoring: {
        totalScore: 40,
        maxScore: 40,
        percentageScore: 100,
        recommended: true,
        questionBreakdown: [
          { id: 'q_work_exp', label: 'Pengalaman Kerja Relevan', answer: '4 Tahun Operator CNC', points: 25, maxPoints: 25 },
          { id: 'q_skill_custom', label: 'Kemampuan Membaca Gambar', answer: 'Bisa baca gambar teknik 2D/3D', points: 15, maxPoints: 15 }
        ]
      }
    }
  });
  assert.ok(pairs.length >= 5);
  const expPair = pairs.find(p => p.question === 'Pengalaman Kerja Relevan');
  assert.equal(expPair?.answer, '4 Tahun Operator CNC');
  assert.equal(expPair?.points, 25);
  assert.ok(pairs.some(p => p.question === 'Tempat tinggal saat ini' && p.answer.includes('Pasuruan') && p.answer.includes('Beji')));
  assert.equal(scoreSummary?.totalScore, 40);
  assert.equal(scoreSummary?.recommended, true);

  const adminText = fs.readFileSync('assets/js/admin.js', 'utf8');
  const modalsText = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(adminText.includes('data-stage1-row='), 'Stage 1 rows must expose data-stage1-row for click-to-inspect');
  assert.ok(adminText.includes('openStage1LeadDetailModal'), 'Stage 1 row click must open Lead Q&A detail modal');
  assert.ok(modalsText.includes('stage1-lead-detail-modal'), 'Modal markup must define stage1-lead-detail-modal');
});

test('Dynamic current-date defaults & clean UI/meal printout across reports and ops views', async () => {
  const { getLocalTodayIso, getLocalCurrentMonthKey, getCurrentDriverHalfPeriod } = await import('../assets/js/workspace-logic.js');
  assert.equal(getLocalTodayIso(new Date(2027, 2, 9)), '2027-03-09');
  assert.equal(getLocalCurrentMonthKey(new Date(2027, 2, 9)), '2027-03');
  assert.equal(getCurrentDriverHalfPeriod(new Date(2027, 2, 9)), 'P1');
  assert.equal(getCurrentDriverHalfPeriod(new Date(2027, 2, 20)), 'P2');

  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-05',
    employees: [{ id: 's1', employee_no: 'ST 101', full_name: 'Ani', department: 'PRODUKSI', position: 'Operator', status: 'Active' }],
    rawEvents: [{ employee_no: 'ST 101', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' }]
  });
  const groupedMeal = groupMealReportByDepartment(mealRep);
  const mealHtml = buildStaffMealGlobalPrintSheetHtml({
    mealRep,
    groupedMeal,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.ok(!mealHtml.includes('CAKUPAN :'), 'Global meal print header must omit CAKUPAN line');
  assert.ok(!mealHtml.includes('TARIF :'), 'Global meal print header must omit TARIF guide line');

  const opsViewsText = fs.readFileSync('assets/js/ops-views.js', 'utf8');
  const driverReportsText = fs.readFileSync('assets/js/driver-reports.js', 'utf8');
  assert.ok(!driverReportsText.includes("'2026-11'"), 'driver-reports.js must not hardcode 2026-11 default month');
  assert.ok(!opsViewsText.includes("'2026-11-06'"), 'ops-views.js must not hardcode 2026-11-06 default anchor date');
  assert.ok(!opsViewsText.includes('TARIF : RP'), 'Single-dept meal printout must omit TARIF guide line');
  assert.ok(!opsViewsText.includes('Frequency ditentukan oleh'), 'PR Settings must omit instructional ops-sub-note');
});

test('Stock movement universal search, Root Admin edit integrity, and Report ATK / Plan PR column alignment', async () => {
  const {
    filterStationeryMovements,
    updateStationeryMovementRecord,
    computeSuggestedPurchaseInPurchaseUnit,
    enrichStockPeriodikWithPlan
  } = await import('../assets/js/stationery-logic.js');

  const baseItems = normalizeStationeryItems([
    { id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', unit: 'RIM', purchase_unit: 'BOX', conversion_qty: 5, opening_stock: 10, current_stock: 12 },
    { id: 'stk-2', item_code: '10002', item_name: 'PULPEN HITAM', unit: 'PCS', purchase_unit: 'PACK', conversion_qty: 12, opening_stock: 24, current_stock: 10 }
  ]);
  const movements = [
    { id: 'mv-1', tx_date: '2026-11-10', tx_type: 'OUT', item_id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', qty: 3, unit: 'RIM', sloc_canonical: 'FINANCE', notes: 'Kebutuhan audit', created_by: 'Diana' },
    { id: 'mv-2', tx_date: '2026-11-11', tx_type: 'IN', item_id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', qty: 5, unit: 'RIM', sloc_canonical: 'HR GA', notes: 'Restock vendor', created_by: 'Hendra' }
  ];

  // Universal search matches department, type alias, notes, qty, creator
  assert.equal(filterStationeryMovements(movements, 'finance').length, 1);
  assert.equal(filterStationeryMovements(movements, 'audit').length, 1);
  assert.equal(filterStationeryMovements(movements, 'barang masuk').length, 1);
  assert.equal(filterStationeryMovements(movements, 'hendra').length, 1);
  assert.equal(filterStationeryMovements(movements, '').length, 2);

  // Edit movement: change mv-1 qty from OUT 3 to OUT 5 on stk-1 (net stock delta = -2 -> 12 - 2 = 10)
  const edited = updateStationeryMovementRecord({
    items: baseItems,
    ledger: movements,
    movementId: 'mv-1',
    patch: { tx_date: '2026-11-10', tx_type: 'OUT', item_id: 'stk-1', department: 'FINANCE', qty: 5, notes: 'Revisi audit' }
  });
  assert.equal(edited.items.find(i => i.id === 'stk-1').current_stock, 10);
  assert.equal(edited.updatedEntry.notes, 'Revisi audit');

  // Guard negative stock when edit would underflow current_stock
  assert.throws(() => updateStationeryMovementRecord({
    items: baseItems,
    ledger: movements,
    movementId: 'mv-1',
    patch: { tx_date: '2026-11-10', tx_type: 'OUT', item_id: 'stk-1', department: 'FINANCE', qty: 99, notes: 'Too high' }
  }), /menjadi minus/i);

  // Root Admin gating check in ops-views.js
  const opsViewsText = fs.readFileSync('assets/js/ops-views.js', 'utf8');
  assert.ok(opsViewsText.includes('isRootAdmin') && opsViewsText.includes('ops-atk-mv-edit'), 'Stock movement edit must be gated by Root Admin');
  assert.ok(opsViewsText.includes('ops-atk-mv-search'), 'Stock movement view must render universal search input');

  // Report ATK enrichment & Plan PR Purchase Decision defaulting + Sesuaikan Pembelian
  assert.equal(computeSuggestedPurchaseInPurchaseUnit({ deficit: 12, conversionQty: 5, currentStock: 0, warehouseCapacity: 0, minPurchaseQty: 1 }), 3); // ceil(12/5) = 3 BOX
  const plan = buildPurchasePlanSuggestions({ items: baseItems, ledger: movements, purchasePeriod: '1w', referenceDate: '2026-11-24' });
  const enriched = enrichStockPeriodikWithPlan({
    stockPeriodik: [
      { no: 1, id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', unit: 'RIM', openingStock: 10, inQty: 5, outQty: 3, closingStock: 12 },
      { no: 2, id: 'stk-2', item_code: '10002', item_name: 'PULPEN HITAM', unit: 'PCS', openingStock: 24, inQty: 0, outQty: 14, closingStock: 10 }
    ],
    planRows: plan.rows
  });
  assert.equal(enriched[0].purchaseUnit, 'BOX');
  assert.ok('suggestedPurchaseQty' in enriched[0] && 'frequency' in enriched[0]);

  const periodikById = new Map(enriched.map(r => [r.id, r]));
  const prRows = buildPurchaseRequisitionWorkspaceRows({
    planRows: plan.rows,
    stockPeriodikById: periodikById,
    defaultDecisionToSuggestion: true
  });
  for (const r of prRows.rows) {
    assert.equal(Number(r.decisionQty), Number(r.suggestedPurchaseQty), 'Purchase Decision must default to Saran Pembelian');
  }
  assert.ok(opsViewsText.includes('Sesuaikan Pembelian'), 'Plan PR must include Sesuaikan Pembelian toggle button');
});

test('Lead Register dynamically recalculates scores and Q&A breakdown when vacancy or global scoring config changes', async () => {
  const { DEFAULT_VACANCIES, DEFAULT_RECRUITMENT_SCORING_CONFIG, recalculateLeadScore } = await import('../assets/js/vacancy-logic.js');
  const { buildLeadRegisterQaItems } = await import('../assets/js/workspace-logic.js');

  const lead = {
    id: 'lead-cnc-live',
    full_name: 'Rizky Pratama',
    position: 'CNC',
    source: 'Jobstreet',
    whatsapp: '081234560011',
    city: 'Pasuruan',
    district: 'Bangil',
    recommendation: 'Recommended',
    experience_details: {
      cncMachine: 'CNC Router 3-Axis',
      company: 'PT Karya Kayu',
      duration: 'Lebih dari 6 bulan',
      explanation: 'Setting dan G-code',
      // Intentionally stale historical snapshot that must be ignored once latest config is supplied
      _scoring: {
        totalScore: 50,
        maxScore: 100,
        percentageScore: 50,
        recommended: false,
        questionBreakdown: []
      }
    }
  };

  // 1. Default CNC config: Bangil is other location (10/20) + questions (25+0+45+10=80/80) = 90/100 (90%) Qualified
  const baseScore = recalculateLeadScore(lead, DEFAULT_VACANCIES, DEFAULT_RECRUITMENT_SCORING_CONFIG);
  assert.equal(baseScore.locationScore, 10);
  assert.equal(baseScore.totalScore, 90);
  assert.equal(baseScore.maxScore, 100);
  assert.equal(baseScore.percentageScore, 90);
  assert.equal(baseScore.recommended, true);

  // 2. Edit vacancy: add Pasuruan - Bangil to primaryDistricts + reduce duration option score + raise minScore to 95%
  const updatedVacancies = structuredClone(DEFAULT_VACANCIES);
  const cnc = updatedVacancies.find(v => v.id === 'cnc');
  cnc.primaryDistricts.push('Pasuruan - Bangil');
  const durQ = cnc.questions.find(q => q.id === 'duration');
  durQ.options.find(o => o.label === 'Lebih dari 6 bulan').score = 15; // max becomes 20 + 25 + 0 + 15 + 10 = 70, score = 20+25+15+10 = 70
  cnc.minScore = 95;
  cnc.minScoreMode = 'percentage';

  const afterDistrictAndOption = recalculateLeadScore(lead, updatedVacancies, DEFAULT_RECRUITMENT_SCORING_CONFIG);
  assert.equal(afterDistrictAndOption.locationScore, 20);
  assert.equal(afterDistrictAndOption.totalScore, 70);
  assert.equal(afterDistrictAndOption.maxScore, 70);
  assert.equal(afterDistrictAndOption.percentageScore, 100);
  assert.equal(afterDistrictAndOption.recommended, true);

  // 3. Switch to points mode via global scoring config with threshold 80 pts -> 70 < 80 becomes Below Min
  cnc.minScore = null;
  cnc.minScoreMode = 'inherit';
  const pointsConfig = { ...DEFAULT_RECRUITMENT_SCORING_CONFIG, scoringMode: 'points', defaultMinScore: 80 };
  const afterGlobalPoints = recalculateLeadScore(lead, updatedVacancies, pointsConfig);
  assert.equal(afterGlobalPoints.scoringMode, 'points');
  assert.equal(afterGlobalPoints.threshold, 80);
  assert.equal(afterGlobalPoints.recommended, false);

  // 4. Q&A popup breakdown reflects live updated points and maxPoints
  const { pairs, scoreSummary } = buildLeadRegisterQaItems(lead, {
    vacancies: updatedVacancies,
    scoringConfig: pointsConfig
  });
  const durPair = pairs.find(p => p.question === 'Berapa lama pengalaman?');
  assert.equal(durPair?.points, 15);
  assert.equal(durPair?.maxPoints, 15);
  const locPair = pairs.find(p => p.question === 'Tempat tinggal saat ini');
  assert.equal(locPair?.points, 20);
  assert.equal(locPair?.maxPoints, 20);
  assert.equal(scoreSummary?.totalScore, 70);
  assert.equal(scoreSummary?.recommended, false);
});

test('Auto-update version check prevents infinite reload loops and resetAllBrowserCachesAndStorage notifies SW purge', async () => {
  const {
    hasBuildMismatch,
    performLoopSafeReload,
    resetAllBrowserCachesAndStorage
  } = await import('../assets/js/cache.js');

  assert.equal(hasBuildMismatch('20261124-hrga-workspace-22', { assetVersion: '20261124-hrga-workspace-22-abc123' }), true);
  assert.equal(hasBuildMismatch('20261124-hrga-workspace-22-abc123', { assetVersion: '20261124-hrga-workspace-22-abc123' }), false);

  const sessStoreMap = new Map();
  const mockSession = {
    getItem: k => sessStoreMap.get(k) ?? null,
    setItem: (k, v) => sessStoreMap.set(k, String(v)),
    clear: () => sessStoreMap.clear()
  };
  const navigated = [];

  const first = await performLoopSafeReload({
    currentBuild: '20261124-hrga-workspace-22-old',
    nextVersion: '20261124-hrga-workspace-22-new',
    currentHref: 'http://localhost:3000/apply/?posisi=CNC',
    sessionStore: mockSession,
    cachesApi: null,
    serviceWorkerApi: null,
    navigateFn: url => navigated.push(url),
    nowMs: 99999
  });
  assert.equal(first.reloaded, true);
  assert.ok(navigated[0].includes('posisi=CNC') && navigated[0].includes('_fresh=99999'));

  // Second attempt for the same target version must not loop
  const second = await performLoopSafeReload({
    currentBuild: '20261124-hrga-workspace-22-old',
    nextVersion: '20261124-hrga-workspace-22-new',
    currentHref: 'http://localhost:3000/apply/?posisi=CNC',
    sessionStore: mockSession,
    cachesApi: null,
    serviceWorkerApi: null,
    navigateFn: url => navigated.push(url),
    nowMs: 100000
  });
  assert.equal(second.reloaded, false);
  assert.equal(second.reason, 'already_reloaded_for_version');

  const swMessages = [];
  let unregisteredCount = 0;
  const resetSummary = await resetAllBrowserCachesAndStorage({
    cachesApi: { keys: async () => ['c1'], delete: async () => true },
    serviceWorkerApi: {
      controller: { postMessage: msg => swMessages.push(msg) },
      getRegistrations: async () => [{
        active: { postMessage: msg => swMessages.push(msg) },
        unregister: async () => { unregisteredCount++; return true; }
      }]
    },
    idbFactory: null,
    localStore: { clear: () => {} },
    sessionStore: mockSession
  });
  assert.equal(resetSummary.cachesDeleted, 1);
  assert.equal(resetSummary.workersUnregistered, 1);
  assert.equal(unregisteredCount, 1);
  assert.ok(swMessages.some(m => m?.type === 'CLEAR_ALL_CACHES'));

  const swText = fs.readFileSync('sw.js', 'utf8');
  assert.ok(swText.includes('CLEAR_ALL_CACHES'), 'sw.js must listen for CLEAR_ALL_CACHES message');
  assert.ok(swText.includes("cache: 'no-store'"), 'sw.js must fetch assets/HTML with cache: no-store');
});

test('Report ATK frequency sort, All Rows defaults, Purchase Plan/PR exact columns, and Print PR PERIODE KEBUTUHAN', async () => {
  const { sortStockPeriodikByFrequency } = await import('../assets/js/stationery-logic.js');

  assert.equal(computeNextPurchasePlanWindow('1w', '2026-11-24').requirementColumnLabel, 'Kebutuhan Mingguan');
  assert.equal(computeNextPurchasePlanWindow('2w', '2026-11-24').requirementColumnLabel, 'Kebutuhan 2 Mingguan');
  assert.equal(computeNextPurchasePlanWindow('1m', '2026-11-24').requirementColumnLabel, 'Kebutuhan Bulanan');

  const sorted = sortStockPeriodikByFrequency([
    { no: 1, id: 'a', item_name: 'ZEBRA PEN', favRank: 55, outQty: 1, frequency: 'Very Slow Moving' },
    { no: 2, id: 'b', item_name: 'ALPHA TAPE', favRank: 12, outQty: 10, frequency: 'Fast Moving' },
    { no: 3, id: 'c', item_name: 'BETA PAPER', favRank: 2, outQty: 40, frequency: 'Very Fast Moving' },
    { no: 4, id: 'd', item_name: 'GAMMA CLIP', favRank: 35, outQty: 3, frequency: 'Slow Moving' },
    { no: 5, id: 'e', item_name: 'DELTA INK', favRank: 1, outQty: 60, frequency: 'Very Fast Moving' }
  ]);
  assert.deepEqual(sorted.map(r => r.id), ['e', 'c', 'b', 'd', 'a']);
  assert.deepEqual(sorted.map(r => r.no), [1, 2, 3, 4, 5]);

  const opsViewsText = fs.readFileSync('assets/js/ops-views.js', 'utf8');
  assert.ok(opsViewsText.includes("host.dataset.atkPageSize || 'all'"), 'Report ATK Periodik must default to All Rows');
  assert.ok(opsViewsText.includes("host.dataset.atkFavTopN || 'all'"), 'Barang Terfavorit must default to All Rows');
  assert.ok(opsViewsText.includes("host.dataset.atkPlanTopN || 'all'"), 'Purchase Plan Suggestion must default to All Rows');
  assert.ok(opsViewsText.includes('>All Rows<'), 'Pagination selector must display All Rows option');

  // Report Stock Periodik 7 columns
  assert.match(
    opsViewsText,
    /No<\/th>\s*<th[^>]*>Nama Item<\/th>\s*<th[^>]*>Stock Awal<\/th>\s*<th[^>]*>Masuk<\/th>\s*<th[^>]*>Keluar<\/th>\s*<th[^>]*>Saldo Akhir<\/th>\s*<th[^>]*>Frekuensi<\/th>/
  );
  // Purchase Plan Suggestion 10 columns
  assert.match(
    opsViewsText,
    /Priority<\/th>\s*<th[^>]*>Nama Item<\/th>\s*<th[^>]*>Stok Saat ini<\/th>\s*<th[^>]*>\$\{esc\(plan\.window\.requirementColumnLabel\)\}<\/th>\s*<th[^>]*>Stok Minimal<\/th>\s*<th[^>]*>Kapasitas Gudang<\/th>\s*<th[^>]*>Satuan<\/th>\s*<th[^>]*>Saran Pembelian \(Qty\)<\/th>\s*<th[^>]*>Satuan Pembelian<\/th>\s*<th[^>]*>Keterangan<\/th>/
  );
  // Print Purchase Requisition uses PERIODE KEBUTUHAN instead of bare PERIODE
  const printPrSlice = opsViewsText.slice(
    opsViewsText.indexOf('function buildPurchaseRequisitionPrintPagesHtml'),
    opsViewsText.indexOf('export async function renderStationeryReportsView')
  );
  assert.ok(printPrSlice.includes('<span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>'));
  assert.ok(!printPrSlice.includes('<span class="drv-pdf-header-lbl">PERIODE</span>'));
});

test('Leads Map kecamatan coordinates cover all 154 catalog districts and lay out jejer-jejer pins without overlap', async () => {
  const { DISTRICTS_BY_CITY } = await import('../assets/js/vacancy-logic.js');
  const {
    resolveLeadDistrictLocation,
    lookupStaticDistrictCoord,
    computeJejerPinCoordinates,
    computeJejerPixelOffset,
    filterLeadMapEntries,
    buildLeadMapDataset
  } = await import('../assets/js/lead-map-logic.js');

  // 1. Every city/district entry in DISTRICTS_BY_CITY resolves directly at district precision
  let checkedCount = 0;
  for (const [city, districts] of Object.entries(DISTRICTS_BY_CITY)) {
    for (const district of districts) {
      const hit = lookupStaticDistrictCoord(city, district);
      assert.ok(hit, `Missing static coordinate for ${city} - ${district}`);
      assert.equal(hit.precision, 'district', `Expected district precision for ${city} - ${district}`);
      assert.ok(Number.isFinite(hit.lat) && Number.isFinite(hit.lng));
      checkedCount += 1;
    }
  }
  assert.equal(checkedCount, 154);

  // Extended East Java districts also resolve cleanly
  assert.equal(lookupStaticDistrictCoord('Jember', 'Sumbersari')?.precision, 'district');
  assert.equal(lookupStaticDistrictCoord('Banyuwangi', 'Genteng')?.precision, 'district');

  // 2. Jejer-jejer side-by-side pin geometry (geographic + zoom-invariant pixel offset)
  const single = computeJejerPinCoordinates(-7.598, 112.785, 0, 1);
  assert.deepEqual({ lat: single.lat, lng: single.lng }, { lat: -7.598, lng: 112.785 });

  const row4 = [0, 1, 2, 3].map(i => computeJejerPinCoordinates(-7.598, 112.785, i, 4));
  // Centered horizontally on same latitude, strictly increasing longitude
  assert.ok(row4.every(p => p.lat === row4[0].lat));
  for (let i = 1; i < row4.length; i += 1) {
    assert.ok(row4[i].lng > row4[i - 1].lng, 'Jejer pins must advance left-to-right cleanly');
  }

  const px4 = [0, 1, 2, 3].map(i => computeJejerPixelOffset(i, 4));
  assert.deepEqual(px4.map(p => p.dx), [-51, -17, 17, 51]);
  assert.ok(px4.every(p => p.dy === 0));

  // 7 pins wrap into 2 rows with zero coordinate duplicates
  const grid7 = Array.from({ length: 7 }, (_, i) => computeJejerPinCoordinates(-7.598, 112.785, i, 7));
  const uniqueCoords = new Set(grid7.map(p => `${p.lat},${p.lng}`));
  assert.equal(uniqueCoords.size, 7);

  // 3. Location parsing & cluster building
  const customLoc = resolveLeadDistrictLocation({ city: 'Area lain', district: 'Kertosono, Nganjuk' });
  assert.equal(customLoc.city, 'Nganjuk');
  assert.equal(customLoc.district, 'Kertosono');

  const sampleEntries = [
    { row: { id: 'l1', full_name: 'A', position: 'CNC', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'green', label: 'Qualified' }, scoreDisplay: { scoring: { recommended: true } }, searchText: 'a cnc bangil' },
    { row: { id: 'l2', full_name: 'B', position: 'Spray', city: 'Pasuruan', district: 'Bangil', recommendation: 'Pending' }, unified: { tone: 'gold', label: 'Below Min' }, scoreDisplay: { scoring: { recommended: false } }, searchText: 'b spray bangil' },
    { row: { id: 'l3', full_name: 'C', position: 'Las', city: 'Sidoarjo', district: 'Waru', recommendation: 'Recommended' }, unified: { tone: 'teal', label: 'Invited' }, scoreDisplay: { scoring: { recommended: true } }, searchText: 'c las waru' },
    { row: { id: 'l4', full_name: 'D', position: 'QC', city: 'Area lain', district: 'Kecamatan Misterius' }, unified: { tone: 'gold', label: 'Pending' }, scoreDisplay: {}, searchText: 'd qc' }
  ];
  const dataset = buildLeadMapDataset(sampleEntries, {});
  assert.equal(dataset.mappedLeads.length, 3);
  assert.equal(dataset.unmappedLeads.length, 1);
  assert.equal(dataset.districtClusters[0].count, 2);
  assert.notEqual(dataset.districtClusters[0].items[0].lng, dataset.districtClusters[0].items[1].lng);

  const onlyCnc = filterLeadMapEntries(sampleEntries, { position: 'CNC' });
  assert.equal(onlyCnc.length, 1);
  assert.equal(onlyCnc[0].row.id, 'l1');
});

test('Merged Settings & Lead Map UI wiring contracts hold across index.html, admin.js, and server.js', () => {
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const serverJs = fs.readFileSync('server.js', 'utf8');

  // 1. Sidebar removes duplicate Recruitment >> Settings and defers Leaflet CSS to Leads Map load
  assert.ok(!indexHtml.includes('data-view="settings"'), 'index.html must not contain duplicate Recruitment >> Settings nav item');
  assert.ok(!indexHtml.includes('vendor/leaflet/leaflet.css'), 'index.html must not eagerly block initial boot with vendor/leaflet/leaflet.css');

  // 2. Duplicate renderSettings / positionManagerHtml removed and OCR + Master HTML merged into /form Fields & Sections
  assert.ok(!adminJs.includes('function renderSettings('), 'Duplicate renderSettings must be removed');
  assert.ok(!adminJs.includes('function positionManagerHtml('), 'Duplicate positionManagerHtml must be removed');

  const formTabSlice = adminJs.slice(
    adminJs.indexOf('function renderRecruitFormFieldsTab('),
    adminJs.indexOf('/* ============================================================================\n * USER MANAGEMENT')
  );
  assert.ok(formTabSlice.includes('id="ocr-feature-toggle"'), 'ID Card Scanning (OCR) toggle must live in /form Fields & Sections');
  assert.ok(formTabSlice.includes('templateManagerHtml('), 'Application Master HTML manager must live in /form Fields & Sections');

  // 3. Lead Register exposes 2 cards: Leads Record & Leads Map using static-host-safe ./assets/vendor/leaflet bundle + CDN fallback
  assert.ok(adminJs.includes('data-stage1-card="record"') && adminJs.includes('Leads Record'));
  assert.ok(adminJs.includes('data-stage1-card="map"') && adminJs.includes('Leads Map'));
  assert.ok(adminJs.includes('./assets/vendor/leaflet/leaflet.js'));
  assert.ok(adminJs.includes('./assets/vendor/leaflet/leaflet.css'));
  assert.ok(!adminJs.includes('/vendor/leaflet/leaflet-src.esm.js'), 'Root-relative /vendor/leaflet ESM path breaks subpath static hosting');
  assert.ok(fs.existsSync('assets/vendor/leaflet/leaflet.js'), 'Minified static Leaflet JS must exist under assets/vendor/leaflet/');
  assert.ok(fs.existsSync('assets/vendor/leaflet/leaflet.css'), 'Static Leaflet CSS must exist under assets/vendor/leaflet/');
  assert.ok(fs.existsSync('assets/vendor/leaflet/images/marker-icon.png'), 'Static Leaflet marker images must exist');

  // 4. server.js still keeps legacy /vendor/leaflet/ alias and caches /assets/vendor/ long-term
  assert.ok(serverJs.includes("reqPath.startsWith('/assets/vendor/')"));
});

test('Permanent office map pins (Pasuruan & Surabaya), comma/dot coords, named candidate pins, and de-overlapped placement work accurately', async () => {
  const {
    DEFAULT_PERMANENT_MAP_PINS,
    parseGeoCoord,
    normalizePermanentMapPins,
    resolvePermanentMapPins,
    formatLeadPinName,
    resolveLeadClusterScreenPlacements
  } = await import('../assets/js/lead-map-logic.js');

  // 1. Default permanent pins match Kantor Pasuruan & Kantor Surabaya coordinates
  assert.equal(DEFAULT_PERMANENT_MAP_PINS.length, 2);
  assert.deepEqual(
    DEFAULT_PERMANENT_MAP_PINS.map(p => ({ name: p.name, lat: p.lat, lng: p.lng, active: p.active })),
    [
      { name: 'Kantor Pasuruan', lat: -7.622228, lng: 112.709341, active: true },
      { name: 'Kantor Surabaya', lat: -7.295438, lng: 112.706691, active: true }
    ]
  );

  // 2. Indonesian comma decimal & dot decimal parsing
  assert.equal(parseGeoCoord('-7,622228'), -7.622228);
  assert.equal(parseGeoCoord('112,709341'), 112.709341);
  assert.equal(parseGeoCoord('-7.295438'), -7.295438);
  assert.equal(parseGeoCoord('abc'), null);

  assert.equal(resolvePermanentMapPins(undefined).length, 2);
  assert.equal(resolvePermanentMapPins([]).length, 0);
  const normalizedCustom = normalizePermanentMapPins([
    { name: 'Gudang Gempol', lintang: '-7,561200', bujur: '112,695100', active: true },
    { name: '', lat: -7, lng: 112 }
  ]);
  assert.equal(normalizedCustom.length, 1);
  assert.equal(normalizedCustom[0].lat, -7.5612);
  assert.equal(normalizedCustom[0].lng, 112.6951);

  // 3. Candidate pin label always uses candidate name, never a number
  assert.equal(formatLeadPinName('Rizky Pratama'), 'Rizky Pratama');
  assert.equal(formatLeadPinName('Budi Santoso'), 'Budi Santoso');
  assert.equal(formatLeadPinName('Muhammad Rizky Aditya Pratama'), 'Muhammad Rizky');
  assert.equal(formatLeadPinName('Abdurrahman Wahyudinata'), 'Abdurrahman W.');
  assert.equal(formatLeadPinName(''), 'Kandidat');

  // 4. Screen-space placement keeps Kantor Pasuruan & nearby Pandaan/Bangil named pins non-overlapping at zoom 10
  const { placementsByClusterKey } = resolveLeadClusterScreenPlacements({
    fixedPins: [
      { id: 'kantor-pasuruan', name: 'Kantor Pasuruan', x: 400, y: 300 }
    ],
    clusters: [
      {
        districtKey: 'pasuruan|pandaan',
        x: 398,
        y: 319, // 19px south of Kantor Pasuruan at overview zoom
        items: [
          { name: 'Andi Wijaya', label: 'Andi Wijaya' },
          { name: 'Siti Aminah', label: 'Siti Aminah' }
        ]
      },
      {
        districtKey: 'pasuruan|bangil',
        x: 455,
        y: 283,
        items: [
          { name: 'Rizky Pratama', label: 'Rizky Pratama' },
          { name: 'Dimas Saputra', label: 'Dimas Saputra' },
          { name: 'Fajar Hidayat', label: 'Fajar Hidayat' },
          { name: 'Teguh Widodo', label: 'Teguh Widodo' }
        ]
      }
    ],
    zoom: 10
  });
  assert.equal(placementsByClusterKey['pasuruan|pandaan'].length, 2);
  assert.equal(placementsByClusterKey['pasuruan|bangil'].length, 4);
  // Two Pandaan pins sit side-by-side cleanly apart
  assert.notEqual(
    placementsByClusterKey['pasuruan|pandaan'][0].dx,
    placementsByClusterKey['pasuruan|pandaan'][1].dx
  );

  // 5. Wiring checks in admin.js
  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes("id: 'map-pins'") && adminJs.includes('renderRecruitMapPinsTab'));
  assert.ok(adminJs.includes('leads_map_permanent_pins'));
  assert.ok(adminJs.includes('lead-office-pin') && adminJs.includes('lead-pin-named'));
  assert.ok(!adminJs.includes('buildLeadPinInitials('), 'Candidate pins must display names rather than initials/numbers');
});

test('Leads Map uses strictly 2 unambiguous statuses (Qualified & Below Min) matching scoring and Lead Register Recommended', async () => {
  const {
    getLeadPinTone,
    filterLeadMapEntries,
    buildLeadMapDataset
  } = await import('../assets/js/lead-map-logic.js');

  // 1. Live scoring Qualified stays green even if unified status is Lead Register · Recommended (tone blue) or Invited/Form Submitted (teal/blue)
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'blue', label: 'Lead Register · Recommended' },
      { scoring: { recommended: true, totalScore: 90, maxScore: 100 } },
      { recommendation: 'Recommended' }
    ),
    { tone: 'green', hex: '#15803d', label: 'Qualified' }
  );
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'teal', label: 'Invited' },
      { scoring: { recommended: true, totalScore: 80, maxScore: 100 } },
      { recommendation: 'Pending' }
    ),
    { tone: 'green', hex: '#15803d', label: 'Qualified' }
  );

  // 2. Live scoring Below Min stays gold even if raw recommendation was stale 'Recommended' or unified tone is green
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'green', label: 'DISC Completed' },
      { scoring: { recommended: false, totalScore: 55, maxScore: 100 } },
      { recommendation: 'Recommended' }
    ),
    { tone: 'gold', hex: '#b45309', label: 'Below Min' }
  );

  // 3. When scoring rubric is absent (null), Lead Register · Recommended / recommendation=Recommended equals Qualified
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'blue', label: 'Lead Register · Recommended' },
      { scoring: null },
      { recommendation: 'Recommended' }
    ),
    { tone: 'green', hex: '#15803d', label: 'Qualified' }
  );
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'gray', label: 'Lead Register · Not Recommended' },
      { scoring: null },
      { recommendation: 'Not Recommended' }
    ),
    { tone: 'gold', hex: '#b45309', label: 'Below Min' }
  );
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'gray', label: 'Lead Register · Pending' },
      { scoring: null },
      { recommendation: 'Pending' }
    ),
    { tone: 'gold', hex: '#b45309', label: 'Below Min' }
  );

  // 4. Filter & cluster qualifiedCount work cleanly across both statuses
  const entries = [
    { row: { id: 'q1', full_name: 'Rizky', position: 'CNC', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'blue', label: 'Lead Register · Recommended' }, scoreDisplay: { scoring: { recommended: true } }, searchText: 'rizky cnc' },
    { row: { id: 'q2', full_name: 'Siti', position: 'QC Inspektur', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'blue', label: 'Lead Register · Recommended' }, scoreDisplay: { scoring: null }, searchText: 'siti qc' },
    { row: { id: 'b1', full_name: 'Wahyu', position: 'OP. Produksi', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'gray', label: 'Lead Register · Pending' }, scoreDisplay: { scoring: { recommended: false } }, searchText: 'wahyu op' }
  ];
  assert.deepEqual(filterLeadMapEntries(entries, { tone: 'green' }).map(e => e.row.id), ['q1', 'q2']);
  assert.deepEqual(filterLeadMapEntries(entries, { tone: 'gold' }).map(e => e.row.id), ['b1']);
  const ds = buildLeadMapDataset(entries, {});
  assert.equal(ds.districtClusters[0].count, 3);
  assert.equal(ds.districtClusters[0].qualifiedCount, 2);

  // 5. UI contract in admin.js: map filter & legend only have Qualified and Below Min; popup uses pinTone
  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const mapCardSlice = adminJs.slice(
    adminJs.indexOf('function renderStage1MapCard('),
    adminJs.indexOf('async function mountStage1LeafletMap(')
  );
  assert.ok(mapCardSlice.includes('>Qualified</option>') && mapCardSlice.includes('>Below Min</option>'));
  assert.ok(!mapCardSlice.includes('value="teal"') && !mapCardSlice.includes('value="red"'));
  assert.ok(!mapCardSlice.includes('Invited / In Process') && !mapCardSlice.includes('Not Recommended / Rejected'));
  const mountSlice = adminJs.slice(
    adminJs.indexOf('async function mountStage1LeafletMap('),
    adminJs.indexOf('function bindStage1Actions(')
  );
  assert.ok(mountSlice.includes('${esc(pinTone.tone)}">${esc(pinTone.label)}'));
});

test('Extreme performance optimization: lazy bundles, non-blocking Dashboard, static-host cache guards, and /assets/vendor/ serving', async () => {
  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const swJs = fs.readFileSync('sw.js', 'utf8');
  const { fetchServerAssetVersion } = await import('../assets/js/cache.js');

  // 1. Heavy modules must be lazy-loaded, never eagerly imported at top of admin.js
  const topImports = adminJs.slice(0, adminJs.indexOf('const CONTRACT_SETTINGS_STORAGE_KEY'));
  for (const heavyMod of ['admin-modals.js', 'ops-seed-data.js', 'stationery-logic.js', 'driver-logic.js', 'lead-map-logic.js']) {
    const staticImportRe = new RegExp(`from\\s+['"][^'"]*${heavyMod.replace('.', '\\.')}`);
    assert.ok(!staticImportRe.test(topImports), `${heavyMod} must not be statically imported on initial boot`);
  }

  // 2. Dashboard uses cached summary fallback + async hydration and lazy-loads lower module cards
  assert.ok(adminJs.includes('hrga_ops_dash_summary_v1'));
  assert.ok(adminJs.includes('loading="lazy"'));

  // 3. Login screen unauthenticated branch does not eagerly preload workspace modules
  const initSlice = adminJs.slice(adminJs.indexOf('async function init()'));
  assert.ok(!initSlice.includes('scheduleIdleModulePreload()'), 'Unauthenticated Login screen must not trigger idle heavy module preloads');

  // 4. fetchServerAssetVersion skips github.io and memoizes 404/HTML static responses
  let calls = 0;
  const mockSession = (() => {
    const m = new Map();
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
  })();
  const ghResult = await fetchServerAssetVersion({
    hostname: 'hrmbm.github.io',
    sessionStore: mockSession,
    fetchImpl: async () => { calls++; return { ok: true }; }
  });
  assert.equal(ghResult, null);
  assert.equal(calls, 0, 'Must skip /api/version fetch on github.io static hosts');

  const notFoundRes = await fetchServerAssetVersion({
    hostname: 'example.com',
    sessionStore: mockSession,
    fetchImpl: async () => { calls++; return { ok: false, status: 404 }; }
  });
  assert.equal(notFoundRes, null);
  assert.equal(calls, 1);

  const secondCall = await fetchServerAssetVersion({
    hostname: 'example.com',
    sessionStore: mockSession,
    fetchImpl: async () => { calls++; return { ok: false, status: 404 }; }
  });
  assert.equal(secondCall, null);
  assert.equal(calls, 1, 'Subsequent /api/version checks in same session must short-circuit after static 404');

  // 5. SW & Server serve bundled /assets/vendor/leaflet/* properly
  assert.ok(swJs.includes("url.pathname.includes('/assets/vendor/')"));
  const { createApp } = await import('../server.js');
  const http = await import('node:http');
  const { app } = createApp({ warmOnStart: true });
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const leafJsRes = await fetch(`http://127.0.0.1:${port}/assets/vendor/leaflet/leaflet.js`);
    assert.equal(leafJsRes.status, 200);
    assert.match(leafJsRes.headers.get('cache-control') || '', /max-age=604800/);
    const leafCssRes = await fetch(`http://127.0.0.1:${port}/assets/vendor/leaflet/leaflet.css`);
    assert.equal(leafCssRes.status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Report ATK dept_out & favorites use content-fit columns and Material Management supports deleting materials safely', async () => {
  const { removeStationeryMaterialFromDataset } = await import('../assets/js/stationery-logic.js');

  const items = [
    { id: 'atk-001', item_code: '10001', item_name: 'AMPLOP COKLAT UKURAN A3', unit: 'PCS', current_stock: 10 },
    { id: 'atk-002', item_code: '10002', item_name: 'BOLPOINT HITAM', unit: 'PCS', current_stock: 25 }
  ];
  const ledger = [
    { id: 'mv-1', item_id: 'atk-001', qty: 5, tx_type: 'OUT' },
    { id: 'mv-2', item_id: 'atk-002', qty: 12, tx_type: 'OUT' },
    { id: 'mv-3', item_id: 'atk-001', qty: 2, tx_type: 'IN' }
  ];
  const manualPlan = { 'atk-001': { buyQty: 3 }, 'atk-002': { buyQty: 1 } };

  const res = removeStationeryMaterialFromDataset({
    items,
    ledger,
    manualPlan,
    materialId: 'atk-001'
  });

  assert.equal(res.removedItem.id, 'atk-001');
  assert.deepEqual(res.items.map(it => it.id), ['atk-002']);
  assert.deepEqual(res.ledger.map(mv => mv.id), ['mv-2']);
  assert.equal(res.removedMovementCount, 2);
  assert.equal(res.hadManualEntry, true);
  assert.deepEqual(res.manualPlan, { 'atk-002': { buyQty: 1 } });

  assert.throws(() => removeStationeryMaterialFromDataset({
    items,
    ledger,
    manualPlan,
    materialId: 'atk-missing'
  }), /tidak ditemukan/i);

  const opsViewsText = fs.readFileSync('assets/js/ops-views.js', 'utf8');
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');

  // Report ATK Tab 2 & Tab 3 use atk-matrix-fit and content-fit classes
  const stockViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryStockView'),
    opsViewsText.indexOf('function formatIndoLongDate')
  );
  const matrixMatches = stockViewSlice.match(/class="atk-matrix-table atk-matrix-fit"/g) || [];
  assert.equal(matrixMatches.length, 2, 'Both Barang Keluar Per Departemen and Barang Terfavorit must use atk-matrix-fit');
  assert.ok(stockViewSlice.includes('<th class="col-tight c">No</th>'));
  assert.ok(stockViewSlice.includes('<th class="col-tight c">Rank</th>'));
  assert.ok(!stockViewSlice.includes('<th style="width:56px">Rank</th>'), 'Rank header must not hardcode fixed width:56px');
  assert.ok(stockViewSlice.includes('<th class="num col-qty-fit">Total Qty Keluar</th>'));
  assert.ok(stockViewSlice.includes('<th class="col-tight c">Satuan</th>'));
  assert.ok(stockViewSlice.includes('class="col-dept-fit"'));

  assert.ok(workspaceCss.includes('.atk-matrix-table.atk-matrix-fit'));
  assert.ok(workspaceCss.includes('.atk-matrix-table.atk-matrix-fit .atk-sticky-item'));

  // Material Management renders Hapus button + confirmation modal + Supabase/demo cleanup
  const matViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryMaterialsView'),
    opsViewsText.indexOf('export async function getDashboardModuleSummary')
  );
  assert.ok(matViewSlice.includes('class="btn btn-sm btn-secondary mat-del-btn"'));
  assert.ok(matViewSlice.includes("modal.id = 'ops-mat-del-modal'"));
  assert.ok(matViewSlice.includes('removeStationeryMaterialFromDataset'));
  assert.ok(matViewSlice.includes(".from('stationery_movements')\n              .delete()"));
  assert.ok(matViewSlice.includes(".from('stationery_items')\n            .delete()"));
});







