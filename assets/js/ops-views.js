// Operational Views: Attendance Upload, Calendar + National Holiday Import, Staff Management & Reports,
// Directory Delta & Cuti, Drivers (Schedule, Attendance Reconciliation + Overnight Abnormal Case, Reports),
// Stationery & ATK, and Grouped System Operations Settings
import {
  DEFAULT_OPS_SETTINGS,
  DEFAULT_WEEKDAY_OVERTIME_TARIFF,
  DEFAULT_HOLIDAY_OVERTIME_TARIFF,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_CODEBOOK,
  normalizeOpsSettings
} from './ops-settings-logic.js?v=20261124-hrga-workspace-22';
import {
  SEED_EMPLOYEES,
  SEED_STATIONERY_ITEMS,
  SEED_STATIONERY_DEPARTMENTS,
  SEED_STATIONERY_MOVEMENTS,
  SEED_DRIVERS,
  SEED_STAFF_SAMPLES,
  SEED_CALENDAR_DAYS,
  SEED_CUTI_BALANCES,
  SEED_ATTENDANCE_BATCHES,
  SEED_ATTENDANCE_EVENTS,
  SEED_DRIVER_SCHEDULES,
  SEED_DRIVER_RECONCILIATIONS,
  SEED_DRIVER_ADJUSTMENTS,
  SEED_STAFF_REVIEWS,
  SEED_STAFF_MEAL_OVERRIDES
} from './ops-seed-data.js?v=20261124-hrga-workspace-22';
import {
  compactNik,
  parseLaporanTransaksiRows,
  parseDataPresensiRows,
  parseRadinAttendanceRows,
  buildAttendanceBatchResult,
  processStaffAttendancePeriod,
  processStaffMealAllowanceReport,
  getWeeklyMealPeriodWindow,
  shiftIsoDate,
  normalizeStaffAttendanceCode,
  computeEmployeeDirectoryDelta,
  parseCutiSpreadsheetRows,
  evaluateCutiConfirmationGate,
  getIndonesianNationalHolidaysPreset,
  parseHolidayImportRows,
  resolveStaffWorkSchedule,
  evaluateStaffArrivalStatus,
  addMinutesToScheduleCutoff,
  resolveDefaultStaffFocusDate,
  countPendingStaffForSelectedDate,
  groupMealReportByDepartment
} from './attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  isEligibleDriver,
  getEligibleDrivers,
  normalizeScheduleActivities,
  validateDriverSchedules,
  reconcileDriverSchedulesAndAttendance,
  computeDriverDayMetrics,
  DRIVER_SCHEDULE_IMPORT_HEADERS,
  DRIVER_REF_HEADERS,
  DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS,
  buildDriverReferenceRows,
  parseDriverScheduleImportRows
} from './driver-logic.js?v=20261124-hrga-workspace-22';
import {
  renderDriverReportsView as renderDriverReportsModule,
  openDomPrintPreview,
  renderTwoSignatoriesHtml,
  buildStaffMealGlobalPrintSheetHtml
} from './driver-reports.js?v=20261124-hrga-workspace-22';
import {
  resolveCanonicalSloc,
  applyStationeryTransaction,
  applyStationeryBatchTransactions,
  buildStationeryReports,
  normalizeMaterialCode,
  generateNextMaterialCode,
  generateNextDepartmentCode,
  normalizeStationeryItems,
  normalizeStationeryDepartments,
  sliceTopFavoriteItems,
  buildDepartmentUsageChartData,
  buildPurchasePlanSuggestions,
  classifyPurchasePlanFrequency,
  buildPurchaseRequisitionWorkspaceRows,
  buildNextPrDraftCode,
  buildPurchaseRequisitionPrintData,
  deriveDefaultPurchaseUnit,
  parseStationeryMasterImportRows,
  importStationeryMasterDataset,
  parseStationeryMovementImportRows,
  importStationeryMovementsDataset,
  filterStationeryMovements,
  updateStationeryMovementRecord,
  computeSuggestedPurchaseInPurchaseUnit,
  enrichStockPeriodikWithPlan,
  sortStockPeriodikByFrequency,
  removeStationeryMaterialFromDataset
} from './stationery-logic.js?v=20261124-hrga-workspace-22';
import {
  parseEmployeeWorksheetAoa,
  paginateRows,
  normalizeCompanyEntity,
  formatCompanyEntityName,
  getLocalTodayIso,
  getLocalCurrentMonthKey,
  getCurrentDriverHalfPeriod,
  isRootAdminAccount
} from './workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  savePortalSettingsBatch
} from './common.js?v=20261124-hrga-workspace-22';
import {
  cacheGet,
  cacheSet,
  cacheDelete
} from './cache.js?v=20261124-hrga-workspace-22';

const DEMO_OPS_STORAGE_KEY = 'hrga_demo_ops_v3';
const OPS_SETTINGS_KEY = 'hrga_ops_settings_v1';
const DRIVER_ADJUSTMENTS_KEY = 'hrga_driver_adjustments_v1';
const STATIONERY_PLAN_MANUAL_KEY = 'hrga_atk_purchase_plan_manual_v1';
const STATIONERY_PR_DRAFTS_KEY = 'hrga_atk_pr_drafts_v1';
const STATIONERY_DEPTS_KEY = 'hrga_atk_departments_v1';
const STATIONERY_MATERIAL_META_KEY = 'hrga_atk_material_meta_v1';
const ATK_STOCK_CLEANUP_KEY = 'hrga_atk_stock_reset_v22';
const OPS_STATE_IDB_KEY = 'ops_state_snapshot';
const OPS_STATE_TTL_MS = 120000;
const OPS_STATE_IDB_MAX_AGE_MS = 15 * 60 * 1000;

let opsStateCache = null;
let opsStateCacheAt = 0;
let opsStateCacheMode = '';
let opsStatePromise = null;
let opsStateRevalidatePromise = null;

export function invalidateOpsStateCache() {
  opsStateCache = null;
  opsStateCacheAt = 0;
  opsStateCacheMode = '';
  opsStatePromise = null;
  opsStateRevalidatePromise = null;
  cacheDelete(OPS_STATE_IDB_KEY).catch(() => {});
}

function buildOpsPaginationHtml(paged) {
  if (!paged || paged.totalItems <= 0) return '';
  const sizeVal = paged.pageSize === 'all' ? 'all' : String(paged.pageSize);
  return `<div class="table-pagination">
    <div class="pagination-info">Showing ${paged.startIndex}–${paged.endIndex} of ${paged.totalItems}</div>
    <div class="pagination-controls">
      <label>Rows:
        <select class="select page-size-select ops-page-size" aria-label="Rows per page">
          <option value="25" ${sizeVal === '25' ? 'selected' : ''}>25</option>
          <option value="50" ${sizeVal === '50' ? 'selected' : ''}>50</option>
          <option value="100" ${sizeVal === '100' ? 'selected' : ''}>100</option>
          <option value="all" ${sizeVal === 'all' ? 'selected' : ''}>All Rows</option>
        </select>
      </label>
      <button type="button" class="btn btn-sm btn-secondary ops-page-prev" ${paged.page <= 1 ? 'disabled' : ''}>Prev</button>
      <span class="pagination-page-label">Page ${paged.page} / ${paged.totalPages}</span>
      <button type="button" class="btn btn-sm btn-secondary ops-page-next" ${paged.page >= paged.totalPages ? 'disabled' : ''}>Next</button>
    </div>
  </div>`;
}

function bindOpsPagination(slotEl, paged, onChange) {
  if (!slotEl || !paged || paged.totalItems <= 0) return;
  slotEl.querySelector('.ops-page-size')?.addEventListener('change', e => {
    const val = e.target.value;
    onChange(1, val === 'all' ? 'all' : Number(val));
  });
  slotEl.querySelector('.ops-page-prev')?.addEventListener('click', () => {
    if (paged.page > 1) onChange(paged.page - 1, paged.pageSize);
  });
  slotEl.querySelector('.ops-page-next')?.addEventListener('click', () => {
    if (paged.page < paged.totalPages) onChange(paged.page + 1, paged.pageSize);
  });
}

let xlsxModulePromise = null;
export async function loadXlsx() {
  if (!xlsxModulePromise) {
    xlsxModulePromise = import('/vendor/xlsx.mjs')
      .then(m => (m.read ? m : m.default || m))
      .catch(async () => {
        const cdn = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs');
        return cdn.read ? cdn : cdn.default || cdn;
      });
  }
  return xlsxModulePromise;
}

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtIdr(val) {
  return `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;
}

function showFloatingSavedToast(msg, tone = 'info') {
  if (typeof document === 'undefined' || !document.body) return;
  let wrap = document.getElementById('ops-toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'ops-toast-wrap';
    wrap.className = 'ops-toast-wrap';
    document.body.appendChild(wrap);
  }
  const item = document.createElement('div');
  item.className = `ops-toast-item ops-toast-${tone}`;
  item.setAttribute('role', 'status');
  item.textContent = tone === 'ok' ? `✓ ${msg}` : msg;
  wrap.appendChild(item);
  setTimeout(() => {
    item.classList.add('is-leaving');
    setTimeout(() => item.remove(), 220);
  }, 4200);
}

function showInlineBanner(host, msg, tone = 'info') {
  showFloatingSavedToast(msg, tone);
  if (!host) return;
  const old = host.querySelector('.ops-flash-banner');
  if (old) old.remove();
  const div = document.createElement('div');
  div.className = `ops-flash-banner ops-flash-${tone}`;
  div.setAttribute('role', 'status');
  div.textContent = tone === 'ok' ? `✓ ${msg}` : msg;
  host.prepend(div);
  setTimeout(() => div.remove(), 6000);
}

function openPrintHtml(title, bodyHtml, landscape = false) {
  openDomPrintPreview({
    title,
    pagesHtml: `<div class="drv-pdf-sheet">${bodyHtml}</div>`,
    landscape
  });
}

async function exportSheetXlsx(filename, sheetName, aoa) {
  const XLSX = await loadXlsx();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

async function exportMultiSheetObjectsXlsx(filename, sheets = []) {
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const headers = Array.isArray(sh.headers) ? sh.headers : [];
    const rows = Array.isArray(sh.rows) ? sh.rows : [];
    const ws = XLSX.utils.json_to_sheet(rows, headers.length ? { header: headers } : undefined);
    const colsSource = headers.length ? headers : Object.keys(rows[0] || {});
    ws['!cols'] = colsSource.map(h => ({ wch: Math.max(14, String(h).length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, String(sh.name || 'Sheet').slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

function downloadOpsCsvObjects(headers, rows, filename) {
  const escCsv = v => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escCsv).join(','),
    ...(rows || []).map(r => headers.map(h => escCsv(r?.[h] ?? '')).join(','))
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readOpsSpreadsheetObjects(file) {
  const name = String(file?.name || '');
  if (/\.csv$/i.test(name)) {
    const text = String(await file.text()).replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell);
        if (row.some(c => c.trim() !== '')) rows.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(c => c.trim() !== '')) rows.push(row);
    if (rows.length < 2) return [];
    const headers = rows[0].map(h => String(h || '').trim());
    return rows.slice(1).map(cols => {
      const obj = {};
      headers.forEach((h, idx) => { if (h) obj[h] = cols[idx] ?? ''; });
      return obj;
    });
  }
  const XLSX = await loadXlsx();
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) throw new Error('File spreadsheet kosong.');
  return XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
}

// ============================================================================
// State Adapter (Demo LocalStorage + Live Supabase)
// ============================================================================
function readStoredPlanManual() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_PLAN_MANUAL_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveStoredPlanManual(map) {
  try {
    localStorage.setItem(STATIONERY_PLAN_MANUAL_KEY, JSON.stringify(map || {}));
  } catch {}
}

function readStoredPrDrafts() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_PR_DRAFTS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveStoredPrDrafts(drafts) {
  try {
    localStorage.setItem(STATIONERY_PR_DRAFTS_KEY, JSON.stringify(Array.isArray(drafts) ? drafts : []));
  } catch {}
}

function readStoredDepartments() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_DEPTS_KEY) || 'null');
    return Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

function saveStoredDepartments(depts) {
  try {
    localStorage.setItem(STATIONERY_DEPTS_KEY, JSON.stringify(depts || []));
  } catch {}
}

function readStoredMaterialMeta() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_MATERIAL_META_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveStoredMaterialMeta(meta) {
  try {
    localStorage.setItem(STATIONERY_MATERIAL_META_KEY, JSON.stringify(meta || {}));
  } catch {}
}

function extractMaterialMetaMap(items = []) {
  const out = {};
  for (const it of items || []) {
    const code = normalizeMaterialCode(it?.item_code, 0);
    if (!code) continue;
    out[code] = {
      purchase_unit: String(it?.purchase_unit || deriveDefaultPurchaseUnit(it?.item_name || '', it?.unit || 'PCS')).trim().toUpperCase(),
      conversion_qty: Math.max(1, Number(it?.conversion_qty ?? 1) || 1),
      warehouse_capacity: Math.max(0, Math.round(Number(it?.warehouse_capacity ?? 0) || 0)),
      min_purchase_qty: Math.max(1, Number(it?.min_purchase_qty) || 1)
    };
  }
  return out;
}

function mergeMaterialMeta(items = [], metaMap = {}) {
  return normalizeStationeryItems(
    (items || []).map(it => {
      const code = normalizeMaterialCode(it?.item_code, 0);
      const meta = (code && metaMap?.[code]) || (it?.item_code && metaMap?.[it.item_code]) || null;
      if (!meta) return it;
      return {
        ...it,
        purchase_unit: meta.purchase_unit || it.purchase_unit,
        conversion_qty: meta.conversion_qty ?? it.conversion_qty,
        warehouse_capacity: meta.warehouse_capacity ?? it.warehouse_capacity,
        min_purchase_qty: meta.min_purchase_qty ?? it.min_purchase_qty
      };
    })
  );
}

function toSqlStationeryItemRow(it) {
  return {
    id: String(it.id),
    item_code: String(it.item_code),
    item_name: String(it.item_name),
    unit: String(it.unit || 'PCS'),
    opening_stock: Number(it.opening_stock ?? 0),
    current_stock: Number(it.current_stock ?? 0),
    min_stock: Number(it.min_stock ?? 2),
    is_active: it.is_active !== false,
    updated_at: new Date().toISOString()
  };
}

function buildEmptyLiveOpsState() {
  const settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
  const stationeryDepartments = normalizeStationeryDepartments(SEED_STATIONERY_DEPARTMENTS, settings.stationery.canonicalSlocs);
  settings.stationery.canonicalSlocs = stationeryDepartments.map(d => d.name);
  return {
    settings,
    calendarDays: [],
    uploadBatches: [],
    rawEvents: [],
    staffReviews: [],
    staffMealOverrides: [],
    conditionalHolidays: [],
    cutiBalances: [],
    driverSchedules: [],
    driverReconciliations: [],
    driverAdjustments: { kurangGajiByDriver: {} },
    stationeryItems: [],
    stationeryDepartments,
    stationeryMovements: [],
    stationeryPlanManual: readStoredPlanManual(),
    stationeryPrDrafts: readStoredPrDrafts()
  };
}

function buildInitialDemoOpsState() {
  const settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
  const stationeryDepartments = normalizeStationeryDepartments(SEED_STATIONERY_DEPARTMENTS, settings.stationery.canonicalSlocs);
  settings.stationery.canonicalSlocs = stationeryDepartments.map(d => d.name);
  return {
    settings,
    calendarDays: structuredClone(SEED_CALENDAR_DAYS),
    uploadBatches: structuredClone(SEED_ATTENDANCE_BATCHES),
    rawEvents: structuredClone(SEED_ATTENDANCE_EVENTS),
    staffReviews: structuredClone(SEED_STAFF_REVIEWS),
    staffMealOverrides: structuredClone(SEED_STAFF_MEAL_OVERRIDES),
    conditionalHolidays: [],
    cutiBalances: structuredClone(SEED_CUTI_BALANCES),
    driverSchedules: structuredClone(SEED_DRIVER_SCHEDULES),
    driverReconciliations: structuredClone(SEED_DRIVER_RECONCILIATIONS),
    driverAdjustments: structuredClone(SEED_DRIVER_ADJUSTMENTS),
    stationeryItems: normalizeStationeryItems(structuredClone(SEED_STATIONERY_ITEMS)),
    stationeryDepartments,
    stationeryMovements: structuredClone(SEED_STATIONERY_MOVEMENTS),
    stationeryPlanManual: readStoredPlanManual(),
    stationeryPrDrafts: readStoredPrDrafts()
  };
}

export function readDemoOpsState() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_OPS_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const settings = normalizeOpsSettings(raw.settings || DEFAULT_OPS_SETTINGS);
      const rawDepts = Array.isArray(raw.stationeryDepartments) && raw.stationeryDepartments.length
        ? raw.stationeryDepartments
        : (readStoredDepartments() || SEED_STATIONERY_DEPARTMENTS);
      const stationeryDepartments = normalizeStationeryDepartments(rawDepts, settings.stationery.canonicalSlocs);
      settings.stationery.canonicalSlocs = stationeryDepartments.map(d => d.name);

      let atkItems = normalizeStationeryItems(
        Array.isArray(raw.stationeryItems) && raw.stationeryItems.length ? raw.stationeryItems : SEED_STATIONERY_ITEMS
      );
      let atkMovements = Array.isArray(raw.stationeryMovements) ? raw.stationeryMovements : structuredClone(SEED_STATIONERY_MOVEMENTS);

      // One-time cleanup so leftover stock numbers & old sample movements start cleanly at 0
      if (!localStorage.getItem(ATK_STOCK_CLEANUP_KEY)) {
        atkItems = atkItems.map(it => ({ ...it, opening_stock: 0, current_stock: 0 }));
        atkMovements = [];
      }

      const nextState = {
        settings,
        calendarDays: Array.isArray(raw.calendarDays) ? raw.calendarDays : structuredClone(SEED_CALENDAR_DAYS),
        uploadBatches: Array.isArray(raw.uploadBatches) ? raw.uploadBatches : structuredClone(SEED_ATTENDANCE_BATCHES),
        rawEvents: Array.isArray(raw.rawEvents) ? raw.rawEvents : structuredClone(SEED_ATTENDANCE_EVENTS),
        staffReviews: Array.isArray(raw.staffReviews) ? raw.staffReviews : structuredClone(SEED_STAFF_REVIEWS),
        staffMealOverrides: Array.isArray(raw.staffMealOverrides) ? raw.staffMealOverrides : structuredClone(SEED_STAFF_MEAL_OVERRIDES),
        conditionalHolidays: Array.isArray(raw.conditionalHolidays) ? raw.conditionalHolidays : [],
        cutiBalances: Array.isArray(raw.cutiBalances) ? raw.cutiBalances : structuredClone(SEED_CUTI_BALANCES),
        driverSchedules: Array.isArray(raw.driverSchedules) ? raw.driverSchedules : structuredClone(SEED_DRIVER_SCHEDULES),
        driverReconciliations: Array.isArray(raw.driverReconciliations) ? raw.driverReconciliations : structuredClone(SEED_DRIVER_RECONCILIATIONS),
        driverAdjustments: raw.driverAdjustments && typeof raw.driverAdjustments === 'object' ? raw.driverAdjustments : structuredClone(SEED_DRIVER_ADJUSTMENTS),
        stationeryItems: atkItems,
        stationeryDepartments,
        stationeryMovements: atkMovements,
        stationeryPlanManual: raw.stationeryPlanManual && typeof raw.stationeryPlanManual === 'object'
          ? raw.stationeryPlanManual
          : readStoredPlanManual(),
        stationeryPrDrafts: Array.isArray(raw.stationeryPrDrafts)
          ? raw.stationeryPrDrafts
          : readStoredPrDrafts()
      };
      if (!localStorage.getItem(ATK_STOCK_CLEANUP_KEY)) {
        localStorage.setItem(ATK_STOCK_CLEANUP_KEY, '1');
        saveDemoOpsState(nextState);
      }
      return nextState;
    }
  } catch {}
  localStorage.setItem(ATK_STOCK_CLEANUP_KEY, '1');
  const initial = buildInitialDemoOpsState();
  saveDemoOpsState(initial);
  return initial;
}

export function saveDemoOpsState(nextState) {
  try {
    localStorage.setItem(DEMO_OPS_STORAGE_KEY, JSON.stringify(nextState));
  } catch {}
  return nextState;
}

async function fetchFreshLiveOpsState(sb) {
  const state = buildEmptyLiveOpsState();
  try {
    const settled = await Promise.allSettled([
      sb.from('portal_settings').select('key,value').in('key', [OPS_SETTINGS_KEY, DRIVER_ADJUSTMENTS_KEY, STATIONERY_DEPTS_KEY, STATIONERY_PLAN_MANUAL_KEY, STATIONERY_PR_DRAFTS_KEY, STATIONERY_MATERIAL_META_KEY]),
      sb.from('attendance_calendar_days').select('*').order('cal_date', { ascending: true }),
      sb.from('attendance_upload_batches').select('*').order('created_at', { ascending: false }).limit(30),
      sb.from('attendance_raw_events').select('*').order('work_date', { ascending: false }).limit(2500),
      sb.from('staff_attendance_reviews').select('*'),
      sb.from('staff_conditional_holidays').select('*'),
      sb.from('employee_leave_balances').select('*').order('employee_name', { ascending: true }),
      sb.from('driver_daily_schedules').select('*').order('work_date', { ascending: false }),
      sb.from('stationery_items').select('*').order('item_name', { ascending: true }),
      sb.from('stationery_movements').select('*').order('tx_date', { ascending: false }).order('created_at', { ascending: false }).limit(5000),
      sb.from('driver_attendance_reconciliations').select('*'),
      sb.from('staff_meal_overrides').select('*')
    ]);
    const val = idx => (settled[idx]?.status === 'fulfilled' ? settled[idx].value : null);
    const setRes = val(0);
    const calRes = val(1);
    const batRes = val(2);
    const evRes = val(3);
    const revRes = val(4);
    const holRes = val(5);
    const cutiRes = val(6);
    const drvRes = val(7);
    const stkItemRes = val(8);
    const stkMvRes = val(9);
    const recRes = val(10);
    const mealRes = val(11);

    let deptRows = null;
    let materialMeta = readStoredMaterialMeta();
    if (Array.isArray(setRes?.data)) {
      const opsRow = setRes.data.find(r => r.key === OPS_SETTINGS_KEY);
      const adjRow = setRes.data.find(r => r.key === DRIVER_ADJUSTMENTS_KEY);
      const deptRow = setRes.data.find(r => r.key === STATIONERY_DEPTS_KEY);
      const planRow = setRes.data.find(r => r.key === STATIONERY_PLAN_MANUAL_KEY);
      const draftsRow = setRes.data.find(r => r.key === STATIONERY_PR_DRAFTS_KEY);
      const matMetaRow = setRes.data.find(r => r.key === STATIONERY_MATERIAL_META_KEY);
      if (opsRow?.value) state.settings = normalizeOpsSettings(opsRow.value);
      if (adjRow?.value && typeof adjRow.value === 'object') state.driverAdjustments = adjRow.value;
      if (Array.isArray(deptRow?.value)) deptRows = deptRow.value;
      if (planRow?.value && typeof planRow.value === 'object') state.stationeryPlanManual = planRow.value;
      if (Array.isArray(draftsRow?.value)) state.stationeryPrDrafts = draftsRow.value;
      if (matMetaRow?.value && typeof matMetaRow.value === 'object') {
        materialMeta = { ...materialMeta, ...matMetaRow.value };
      }
    }
    state.stationeryDepartments = normalizeStationeryDepartments(
      deptRows || readStoredDepartments() || SEED_STATIONERY_DEPARTMENTS,
      state.settings.stationery.canonicalSlocs
    );
    state.settings.stationery.canonicalSlocs = state.stationeryDepartments.map(d => d.name);

    if (Array.isArray(calRes?.data)) state.calendarDays = calRes.data;
    if (Array.isArray(batRes?.data)) state.uploadBatches = batRes.data;
    if (Array.isArray(evRes?.data)) state.rawEvents = evRes.data;
    if (Array.isArray(revRes?.data)) state.staffReviews = revRes.data;
    if (Array.isArray(holRes?.data)) state.conditionalHolidays = holRes.data;
    if (Array.isArray(cutiRes?.data)) state.cutiBalances = cutiRes.data;
    if (Array.isArray(drvRes?.data)) state.driverSchedules = drvRes.data;
    if (Array.isArray(stkItemRes?.data) && stkItemRes.data.length) {
      state.stationeryItems = mergeMaterialMeta(stkItemRes.data, materialMeta);
    } else {
      state.stationeryItems = mergeMaterialMeta(state.stationeryItems, materialMeta);
    }
    if (Array.isArray(stkMvRes?.data)) state.stationeryMovements = stkMvRes.data;
    if (Array.isArray(recRes?.data)) state.driverReconciliations = recRes.data;
    if (Array.isArray(mealRes?.data)) state.staffMealOverrides = mealRes.data;
  } catch (err) {
    console.warn('Operational schema check fallback:', err?.message || err);
  }
  return state;
}

function triggerOpsBackgroundRevalidate(sb, modeKey) {
  if (opsStateRevalidatePromise || opsStatePromise || !sb) return;
  opsStateRevalidatePromise = fetchFreshLiveOpsState(sb)
    .then(fresh => {
      opsStateCache = fresh;
      opsStateCacheAt = Date.now();
      opsStateCacheMode = modeKey;
      cacheSet(OPS_STATE_IDB_KEY, fresh).catch(() => {});
      return fresh;
    })
    .catch(() => null)
    .finally(() => {
      opsStateRevalidatePromise = null;
    });
}

async function loadOpsState(ctx, force = false) {
  const modeKey = ctx.isDemoMode ? 'demo' : (ctx.supabase ? 'live' : 'fallback');
  if (!force && opsStateCache && opsStateCacheMode === modeKey) {
    if ((Date.now() - opsStateCacheAt) >= OPS_STATE_TTL_MS && modeKey === 'live') {
      triggerOpsBackgroundRevalidate(ctx.supabase, modeKey);
    }
    return opsStateCache;
  }
  if (ctx.isDemoMode || !ctx.supabase) {
    const demoState = readDemoOpsState();
    opsStateCache = demoState;
    opsStateCacheAt = Date.now();
    opsStateCacheMode = modeKey;
    return demoState;
  }
  if (!force && opsStatePromise) {
    return opsStatePromise;
  }
  const sb = ctx.supabase;
  opsStatePromise = (async () => {
    if (!force) {
      const idb = await cacheGet(OPS_STATE_IDB_KEY, { maxAgeMs: OPS_STATE_IDB_MAX_AGE_MS }).catch(() => null);
      if (idb?.value && typeof idb.value === 'object' && idb.value.settings) {
        opsStateCache = idb.value;
        opsStateCacheAt = idb.savedAt || Date.now();
        opsStateCacheMode = modeKey;
        if (idb.stale || (Date.now() - opsStateCacheAt) >= OPS_STATE_TTL_MS) {
          triggerOpsBackgroundRevalidate(sb, modeKey);
        }
        return opsStateCache;
      }
    }
    const state = await fetchFreshLiveOpsState(sb);
    opsStateCache = state;
    opsStateCacheAt = Date.now();
    opsStateCacheMode = modeKey;
    cacheSet(OPS_STATE_IDB_KEY, state).catch(() => {});
    return state;
  })().finally(() => {
    opsStatePromise = null;
  });
  return opsStatePromise;
}

export function preloadOpsState(ctx) {
  return loadOpsState(ctx, false).catch(() => null);
}

function getAllKnownEmployees(ctx) {
  const fromDir = Array.isArray(ctx.getEmployees?.()) ? ctx.getEmployees() : [];
  if (fromDir.length) return fromDir;
  return [...SEED_EMPLOYEES];
}

// ============================================================================
// 1. ATTENDANCE UPLOAD CENTER
// ============================================================================
export async function renderAttendanceUploadView(host, ctx) {
  const state = await loadOpsState(ctx);
  const employees = getAllKnownEmployees(ctx);
  const exceptions = state.rawEvents.filter(e => e.is_exception);

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Attendance Upload Center</h2>
          </div>
          <div class="ops-actions">
            ${ctx.isDemoMode ? '<button type="button" class="btn btn-secondary" id="ops-att-demo-sample">Simulasi Upload Ulang (Dedup Check)</button>' : ''}
          </div>
        </div>
        <div class="ops-form-grid">
          <label class="ops-field">
            <span>Sumber File Absensi</span>
            <select id="ops-upload-source" class="input">
              <option value="mitra_transaksi">1. Laporan Transaksi (.xls / .xlsx — Prioritas Utama)</option>
              <option value="mitra_presensi">2. Data Presensi Mesin (.xls / .xlsx — Pendukung Opsional)</option>
              <option value="radin_xlsx">3. Karyawan Radin Export (.xlsx)</option>
            </select>
          </label>
          <label class="ops-field">
            <span>Pilih File Absensi</span>
            <input id="ops-upload-file" type="file" accept=".xls,.xlsx,.csv" class="input">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-primary" id="ops-upload-run">Proses &amp; Simpan Batch</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid ops-kpi-4">
        <div class="card kpi-card"><div class="kpi-label">Batch Terproses</div><div class="kpi-val">${state.uploadBatches.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Total Log Tersimpan</div><div class="kpi-val">${state.rawEvents.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Log Siap Rekap</div><div class="kpi-val">${state.rawEvents.filter(e => !e.is_exception).length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Antrean Pengecualian</div><div class="kpi-val ${exceptions.length ? 'text-danger' : ''}">${exceptions.length}</div></div>
      </div>

      <div class="card ops-card">
        <h3>Riwayat Batch Upload</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Waktu Upload</th>
                <th>Nama File</th>
                <th>Sumber</th>
                <th>Rentang Tanggal</th>
                <th class="num">Total Baris</th>
                <th class="num">Baru Masuk</th>
                <th class="num">Duplikat Dilewati</th>
                <th class="num">Pengecualian</th>
              </tr>
            </thead>
            <tbody>
              ${state.uploadBatches.length ? state.uploadBatches.map(b => `
                <tr>
                  <td data-sort-value="${esc((b.created_at || '').slice(0, 19))}">${esc((b.created_at || '').slice(0, 16).replace('T', ' '))}</td>
                  <td><b>${esc(b.filename)}</b></td>
                  <td><span class="pill">${esc(b.source_type)}</span></td>
                  <td data-sort-value="${esc(b.period_start || '')}">${esc(b.period_start || '-')} s/d ${esc(b.period_end || '-')}</td>
                  <td class="num">${b.row_count}</td>
                  <td class="num"><b>${b.inserted_count}</b></td>
                  <td class="num">${b.duplicate_count}</td>
                  <td class="num">${b.exception_count ? `<span class="pill danger">${b.exception_count}</span>` : '<span class="pill green">0</span>'}</td>
                </tr>
              `).join('') : '<tr><td colspan="8" class="empty">Belum ada batch upload.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card ops-card">
        <h3>Exception Queue (NIK Tidak Dikenal / Anomali)</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>NIK / PIN Mesin</th>
                <th>Nama File Sumber</th>
                <th>Alasan Pengecualian</th>
                <th>Petakan ke Karyawan</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${exceptions.length ? exceptions.map(ev => `
                <tr>
                  <td data-sort-value="${esc(ev.work_date || '')}">${esc(ev.work_date)}</td>
                  <td><code>${esc(ev.employee_no)}</code></td>
                  <td>${esc(ev.employee_name)} <small>(${esc(ev.source_type)})</small></td>
                  <td><span class="pill gold">${esc(ev.exception_reason || 'Perlu pemetaan')}</span></td>
                  <td>
                    <select class="input ops-map-emp" data-ev-id="${esc(ev.id)}" aria-label="Pilih karyawan untuk ${esc(ev.employee_no)}">
                      <option value="">-- Pilih Karyawan --</option>
                      ${employees.map(emp => `<option value="${esc(emp.employee_no)}">${esc(emp.employee_no)} — ${esc(emp.full_name)}</option>`).join('')}
                    </select>
                  </td>
                  <td>
                    <button type="button" class="btn btn-sm btn-primary ops-resolve-exc" data-ev-id="${esc(ev.id)}">Petakan</button>
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="6" class="empty">Tidak ada anomali. Semua data terpetakan bersih.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const handleBatchSave = async (filename, sourceType, rawPunches) => {
    const result = buildAttendanceBatchResult({
      filename,
      sourceType,
      rawPunches,
      existingEvents: state.rawEvents,
      employees,
      settings: state.settings
    });
    if (ctx.isDemoMode) {
      state.uploadBatches = [result.batch, ...state.uploadBatches];
      state.rawEvents = [...result.accepted, ...state.rawEvents];
      saveDemoOpsState(state);
    } else {
      const { error: batErr } = await ctx.supabase.from('attendance_upload_batches').insert(result.batch);
      if (batErr) {
        showInlineBanner(host, `Gagal menyimpan batch absensi: ${formatAppError(batErr)}`, 'error');
        return;
      }
      if (result.accepted.length) {
        const { error: evErr } = await ctx.supabase.from('attendance_raw_events').insert(result.accepted);
        if (evErr) {
          showInlineBanner(host, `Batch tersimpan, namun sebagian log gagal disimpan: ${formatAppError(evErr)}`, 'error');
          invalidateOpsStateCache();
          return;
        }
      }
      invalidateOpsStateCache();
    }
    await renderAttendanceUploadView(host, ctx);
    showInlineBanner(
      host,
      `Batch "${filename}" selesai: ${result.accepted.length} baru masuk, ${result.duplicateCount} duplikat otomatis dilewati, ${result.exceptions.length} pengecualian.`,
      result.exceptions.length ? 'warn' : 'ok'
    );
  };

  host.querySelector('#ops-upload-run')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-upload-file')?.files?.[0];
    const sourceType = host.querySelector('#ops-upload-source')?.value || 'mitra_transaksi';
    if (!file) {
      showInlineBanner(host, 'Pilih file .xls / .xlsx terlebih dahulu.', 'error');
      return;
    }
    try {
      const XLSX = await loadXlsx();
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      let parsed = [];
      if (sourceType === 'mitra_transaksi') parsed = parseLaporanTransaksiRows(aoa);
      else if (sourceType === 'mitra_presensi') parsed = parseDataPresensiRows(aoa);
      else parsed = parseRadinAttendanceRows(aoa);
      if (!parsed.length) {
        showInlineBanner(host, 'Tidak ada baris absensi valid yang ditemukan di file ini.', 'error');
        return;
      }
      await handleBatchSave(file.name, sourceType, parsed);
    } catch (err) {
      showInlineBanner(host, err?.message || 'Gagal membaca file absensi.', 'error');
    }
  });

  host.querySelector('#ops-att-demo-sample')?.addEventListener('click', async () => {
    await handleBatchSave('Input Utama - Laporan Transaksi (Re-Upload).xls', 'mitra_transaksi', [
      { employee_no: 'ST 120115', employee_name: 'SULIYANTO', work_date: '2026-11-02', punch_time: '07:07:00', raw_code: 'M' },
      { employee_no: 'ST 130117', employee_name: 'ABDUL AJIS', work_date: '2026-11-04', punch_time: '07:28:00', raw_code: 'M' }
    ]);
  });

  host.querySelectorAll('.ops-resolve-exc').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.evId;
      const sel = host.querySelector(`.ops-map-emp[data-ev-id="${id}"]`);
      const targetNik = sel?.value || '';
      if (!targetNik) {
        showInlineBanner(host, 'Pilih karyawan tujuan terlebih dahulu.', 'error');
        return;
      }
      const emp = employees.find(e => e.employee_no === targetNik);
      if (ctx.isDemoMode) {
        const idx = state.rawEvents.findIndex(e => e.id === id);
        if (idx >= 0) {
          state.rawEvents[idx] = {
            ...state.rawEvents[idx],
            employee_no: targetNik,
            employee_name: emp?.full_name || targetNik,
            is_exception: false,
            exception_reason: ''
          };
          saveDemoOpsState(state);
        }
      } else {
        const { error } = await ctx.supabase.from('attendance_raw_events').update({
          employee_no: targetNik,
          employee_name: emp?.full_name || targetNik,
          is_exception: false,
          exception_reason: null
        }).eq('id', id);
        if (error) {
          showInlineBanner(host, `Gagal memetakan pengecualian: ${formatAppError(error)}`, 'error');
          return;
        }
        invalidateOpsStateCache();
      }
      await renderAttendanceUploadView(host, ctx);
      showInlineBanner(host, `Pengecualian berhasil dipetakan ke ${targetNik}.`, 'ok');
    });
  });
}

// ============================================================================
// 2. ATTENDANCE CALENDAR SETTINGS (WITH NATIONAL HOLIDAY IMPORT & OVERRIDE REASON)
// ============================================================================
export async function renderAttendanceCalendarView(host, ctx) {
  const state = await loadOpsState(ctx);
  const currentMonth = host.dataset.calMonth || getLocalCurrentMonthKey();
  const [yr, mo] = currentMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const calMap = new Map(state.calendarDays.map(c => [c.cal_date, c]));
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const rowsHtml = Array.from({ length: daysInMonth }, (_, i) => {
    const dStr = `${yr}-${String(mo).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
    const dow = new Date(`${dStr}T00:00:00Z`).getUTCDay();
    const existing = calMap.get(dStr);
    const type = existing?.day_type || (dow === 0 ? 'WEEKEND' : 'WORKING');
    const rowBg = dow === 0 ? 'ops-cal-row-sun' : (type === 'HOLIDAY' || type === 'CUTI_BERSAMA' ? 'ops-cal-row-hol' : '');
    return `
      <tr class="${rowBg}">
        <td><b>${dStr}</b></td>
        <td>${dayNames[dow]}</td>
        <td>
          <select class="input ops-cal-type" data-date="${dStr}" aria-label="Tipe hari ${dStr}">
            <option value="WORKING" ${type === 'WORKING' ? 'selected' : ''}>WORKING (Hari Kerja)</option>
            <option value="WEEKEND" ${type === 'WEEKEND' ? 'selected' : ''}>WEEKEND (Minggu / Libur)</option>
            <option value="HOLIDAY" ${type === 'HOLIDAY' ? 'selected' : ''}>HOLIDAY (Hari Besar Nasional)</option>
            <option value="CUTI_BERSAMA" ${type === 'CUTI_BERSAMA' ? 'selected' : ''}>CUTI_BERSAMA</option>
          </select>
        </td>
        <td><input type="text" class="input ops-cal-label" data-date="${dStr}" value="${esc(existing?.label || (dow === 0 ? 'Hari Minggu' : ''))}" placeholder="Nama hari libur / operasional"></td>
        <td><input type="text" class="input ops-cal-notes" data-date="${dStr}" value="${esc(existing?.notes || '')}" placeholder="Alasan perubahan manual (opsional)"></td>
      </tr>
    `;
  }).join('');

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Calendar Settings &amp; Hari Besar Nasional</h2>
          </div>
          <div class="ops-actions">
            <input type="month" id="ops-cal-month" class="input" value="${esc(currentMonth)}" aria-label="Pilih bulan kalender">
            <button type="button" class="btn btn-secondary" id="ops-cal-preset">Import Libur Nasional ${yr}</button>
            <button type="button" class="btn btn-primary" id="ops-cal-save">Simpan Kalender Bulan Ini</button>
          </div>
        </div>
        <div class="ops-form-grid" style="margin-top:8px">
          <label class="ops-field">
            <span>Import File Hari Besar (Excel/CSV: Tanggal, Nama Libur, Jenis, Alasan)</span>
            <input type="file" id="ops-cal-import-file" accept=".xlsx,.xls,.csv" class="input">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-secondary" id="ops-cal-import-run">Import File Hari Besar</button>
          </div>
        </div>
      </div>

      <div class="card ops-card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Tanggal</th><th>Hari</th><th>Jenis Hari</th><th>Keterangan</th><th>Alasan Perubahan Manual</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  host.querySelector('#ops-cal-month')?.addEventListener('change', e => {
    host.dataset.calMonth = e.target.value || getLocalCurrentMonthKey();
    renderAttendanceCalendarView(host, ctx);
  });

  const saveCalendarEntries = async entries => {
    if (ctx.isDemoMode) {
      const map = new Map(state.calendarDays.map(c => [c.cal_date, c]));
      entries.forEach(en => map.set(en.cal_date, en));
      state.calendarDays = [...map.values()].sort((a, b) => a.cal_date.localeCompare(b.cal_date));
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('attendance_calendar_days').upsert(entries, { onConflict: 'cal_date' });
      if (error) {
        showInlineBanner(host, `Gagal menyimpan kalender: ${formatAppError(error)}`, 'error');
        return false;
      }
      invalidateOpsStateCache();
    }
    return true;
  };

  host.querySelector('#ops-cal-preset')?.addEventListener('click', async () => {
    const preset = getIndonesianNationalHolidaysPreset(yr);
    const ok = await saveCalendarEntries(preset);
    if (!ok) return;
    await renderAttendanceCalendarView(host, ctx);
    showInlineBanner(host, `Berhasil mengimpor ${preset.length} Hari Besar Nasional tahun ${yr}.`, 'ok');
  });

  host.querySelector('#ops-cal-import-run')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-cal-import-file')?.files?.[0];
    if (!file) {
      showInlineBanner(host, 'Pilih file Excel/CSV daftar hari besar terlebih dahulu.', 'error');
      return;
    }
    try {
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer());
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const parsed = parseHolidayImportRows(aoa);
      if (!parsed.length) {
        showInlineBanner(host, 'Tidak ditemukan tanggal hari besar yang valid di file tersebut.', 'error');
        return;
      }
      const ok = await saveCalendarEntries(parsed);
      if (!ok) return;
      await renderAttendanceCalendarView(host, ctx);
      showInlineBanner(host, `${parsed.length} Hari Besar berhasil diimpor dari "${file.name}".`, 'ok');
    } catch (err) {
      showInlineBanner(host, err?.message || 'Gagal membaca file hari besar.', 'error');
    }
  });

  host.querySelector('#ops-cal-save')?.addEventListener('click', async () => {
    const entries = [...host.querySelectorAll('.ops-cal-type')].map(sel => {
      const date = sel.dataset.date;
      const label = host.querySelector(`.ops-cal-label[data-date="${date}"]`)?.value?.trim() || '';
      const notes = host.querySelector(`.ops-cal-notes[data-date="${date}"]`)?.value?.trim() || '';
      return { cal_date: date, day_type: sel.value, label, notes };
    });
    const ok = await saveCalendarEntries(entries);
    if (!ok) return;
    await renderAttendanceCalendarView(host, ctx);
    showInlineBanner(host, `Kalender ${currentMonth} & alasan perubahan manual berhasil disimpan.`, 'ok');
  });
}

export async function renderStaffHolidayView(host, ctx) {
  const state = await loadOpsState(ctx);
  const employees = getAllKnownEmployees(ctx);

  host.innerHTML = `
    <div class="card ops-card">
      <div class="ops-head">
        <div>
          <h2>Conditional Holiday Schedule (Staff)</h2>
        </div>
      </div>
      <div class="ops-form-grid">
        <label class="ops-field"><span>Tanggal Libur</span><input id="ops-ch-date" type="date" class="input" value="2026-11-10"></label>
        <label class="ops-field"><span>Karyawan</span>
          <select id="ops-ch-nik" class="input">
            ${employees.map(e => `<option value="${esc(e.employee_no)}">${esc(e.employee_no)} — ${esc(e.full_name)} (${esc(e.department || '-')})</option>`).join('')}
          </select>
        </label>
        <label class="ops-field"><span>Catatan / Alasan Tugas</span><input id="ops-ch-notes" type="text" class="input" placeholder="Stock opname / Pengiriman"></label>
        <div class="ops-field ops-field-end"><button type="button" class="btn btn-primary" id="ops-ch-add">Tambahkan Jadwal</button></div>
      </div>
      <div class="table-wrap" style="margin-top:14px">
        <table>
          <thead><tr><th>Tanggal</th><th>NIK</th><th>Nama</th><th>Catatan</th><th>Aksi</th></tr></thead>
          <tbody>
            ${state.conditionalHolidays.length ? state.conditionalHolidays.map(h => `
              <tr>
                <td data-sort-value="${esc(h.work_date || '')}">${esc(h.work_date)}</td>
                <td><code>${esc(h.employee_no)}</code></td>
                <td>${esc(h.employee_name || h.employee_no)}</td>
                <td>${esc(h.notes || '-')}</td>
                <td><button type="button" class="btn btn-sm btn-secondary ops-ch-del" data-id="${esc(h.id)}">Hapus</button></td>
              </tr>
            `).join('') : '<tr><td colspan="5" class="empty">Belum ada penugasan hari libur kondisional.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelector('#ops-ch-add')?.addEventListener('click', async () => {
    const workDate = host.querySelector('#ops-ch-date')?.value;
    const nik = host.querySelector('#ops-ch-nik')?.value;
    const notes = host.querySelector('#ops-ch-notes')?.value?.trim() || '';
    if (!workDate || !nik) return;
    const emp = employees.find(e => e.employee_no === nik);
    const row = {
      id: `ch-${Date.now()}`,
      work_date: workDate,
      employee_no: nik,
      employee_name: emp?.full_name || nik,
      department: emp?.department || '',
      notes
    };
    if (ctx.isDemoMode) {
      state.conditionalHolidays = [row, ...state.conditionalHolidays];
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('staff_conditional_holidays').upsert(row, { onConflict: 'work_date,employee_no' });
      if (error) {
        showInlineBanner(host, `Gagal menambah jadwal libur kondisional: ${formatAppError(error)}`, 'error');
        return;
      }
      invalidateOpsStateCache();
    }
    renderStaffHolidayView(host, ctx);
  });

  host.querySelectorAll('.ops-ch-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (ctx.isDemoMode) {
        state.conditionalHolidays = state.conditionalHolidays.filter(h => h.id !== id);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('staff_conditional_holidays').delete().eq('id', id);
        if (error) {
          showInlineBanner(host, `Gagal menghapus jadwal libur kondisional: ${formatAppError(error)}`, 'error');
          return;
        }
        invalidateOpsStateCache();
      }
      renderStaffHolidayView(host, ctx);
    });
  });
}

// ============================================================================
// 3. EMPLOYEE DIRECTORY EXTENSIONS (DELTA SNAPSHOT RECONCILIATION & CUTI)
// ============================================================================
export async function renderEmployeeExtensionsView(host, tab, ctx) {
  const state = await loadOpsState(ctx);
  const employees = getAllKnownEmployees(ctx);

  if (tab === 'delta') {
    const storedDelta = ctx.getLastDelta?.() || null;
    host.innerHTML = `
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h3>Rekonsiliasi Snapshot Direktori Karyawan (Delta Check)</h3>
          </div>
          <div class="ops-actions">
            ${ctx.isDemoMode ? '<button type="button" class="btn btn-secondary" id="ops-delta-demo">Simulasi Snapshot Baru</button>' : ''}
            <input id="ops-delta-file" type="file" accept=".xls,.xlsx" class="input" style="max-width:260px">
            <button type="button" class="btn btn-primary" id="ops-delta-scan">Analisa Delta</button>
          </div>
        </div>
        ${storedDelta ? `
          <div class="kpi-grid ops-kpi-4" style="margin:12px 0">
            <div class="card kpi-card"><div class="kpi-label">Karyawan Baru</div><div class="kpi-val">${storedDelta.summary.newCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Data Berubah</div><div class="kpi-val">${storedDelta.summary.changedCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Identik</div><div class="kpi-val">${storedDelta.summary.unchangedCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Konflik / Tidak Ditemukan</div><div class="kpi-val">${storedDelta.summary.conflictCount + storedDelta.summary.notFoundCount}</div></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Status Delta</th><th>NIK</th><th>Nama</th><th>Detail Perubahan</th></tr></thead>
              <tbody>
                ${storedDelta.items.filter(it => it.kind !== 'unchanged').slice(0, 60).map(it => `
                  <tr>
                    <td><span class="pill ${it.kind === 'new' ? 'green' : (it.kind === 'changed' ? 'gold' : 'danger')}">${esc(it.kind.toUpperCase())}</span></td>
                    <td><code>${esc(it.employee_no)}</code></td>
                    <td>${esc(it.full_name)}</td>
                    <td>${it.diffs.length ? it.diffs.map(d => `<div><code>${esc(d.field)}</code>: "${esc(d.from)}" → <b>"${esc(d.to)}"</b></div>`).join('') : esc(it.reason)}</td>
                  </tr>
                `).join('') || '<tr><td colspan="4" class="empty">Semua data direktori identik dengan snapshot.</td></tr>'}
              </tbody>
            </table>
          </div>
        ` : '<p class="ops-empty-hint">Unggah file snapshot Excel atau klik Simulasi Snapshot Baru untuk melihat hasil rekonsiliasi delta.</p>'}
      </div>
    `;

    host.querySelector('#ops-delta-demo')?.addEventListener('click', () => {
      const sample = employees.slice(0, 5).map((e, i) => (
        i === 0 ? { ...e, department: 'PROCUREMENT & PURCHASING', phone: '082230164499' } : e
      ));
      sample.push({
        employee_no: 'KT 261199',
        full_name: 'KARYAWAN BARU DEMO',
        department: 'PRODUKSI INDOOR',
        position: 'OPERATOR',
        employment_status: 'KONTRAK',
        join_date: '2026-11-20',
        phone: '081234000111'
      });
      ctx.setLastDelta?.(computeEmployeeDirectoryDelta(sample, employees));
      renderEmployeeExtensionsView(host, 'delta', ctx);
    });

    host.querySelector('#ops-delta-scan')?.addEventListener('click', async () => {
      const file = host.querySelector('#ops-delta-file')?.files?.[0];
      if (!file) {
        showInlineBanner(host, 'Pilih file Excel Data Karyawan terlebih dahulu.', 'error');
        return;
      }
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer());
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const parsed = parseEmployeeWorksheetAoa(aoa);
      if (!parsed.rows.length) {
        showInlineBanner(host, parsed.errors[0] || 'Data karyawan valid tidak ditemukan pada worksheet.', 'error');
        return;
      }
      ctx.setLastDelta?.(computeEmployeeDirectoryDelta(parsed.rows, employees));
      renderEmployeeExtensionsView(host, 'delta', ctx);
    });
    return;
  }

  // Cuti Tab
  const refDate = '2026-11-23';
  const cutiPage = Number(host.dataset.cutiPage || 1) || 1;
  const cutiSizeRaw = host.dataset.cutiPageSize || '50';
  const cutiSize = cutiSizeRaw === 'all' ? 'all' : (Number(cutiSizeRaw) || 50);
  const cutiPaged = paginateRows(state.cutiBalances, cutiPage, cutiSize);

  host.innerHTML = `
    <div class="card ops-card">
      <div class="ops-head">
        <div>
          <h3>Manajemen Cuti Karyawan &amp; Import Cuti.xlsx</h3>
        </div>
        <div class="ops-actions">
          <input id="ops-cuti-file" type="file" accept=".xls,.xlsx" class="input" style="max-width:250px">
          <button type="button" class="btn btn-primary" id="ops-cuti-import">Import Cuti.xlsx</button>
        </div>
      </div>
      <div class="table-wrap" style="margin-top:10px">
        <table>
          <thead>
            <tr>
              <th>NIK</th>
              <th>Nama Karyawan</th>
              <th>PT</th>
              <th>Periode</th>
              <th class="num">Hak</th>
              <th class="num">Bersama</th>
              <th class="num">Diambil</th>
              <th class="num">Pending</th>
              <th class="num">Sisa Cuti</th>
              <th>Tgl Terbit Baru</th>
              <th>Status Konfirmasi</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${cutiPaged.items.map(c => {
              const gate = evaluateCutiConfirmationGate(c, refDate, state.settings);
              return `
                <tr>
                  <td><code>${esc(c.employee_no || '-')}</code></td>
                  <td><b>${esc(c.employee_name)}</b></td>
                  <td>${esc(c.pt_entity)}</td>
                  <td><small>${esc(c.period_label || '-')}</small></td>
                  <td class="num">${c.annual_quota}</td>
                  <td class="num">${c.cuti_bersama_used}</td>
                  <td class="num">${(c.diambil_dates || []).length}</td>
                  <td class="num">${(c.pending_dates || []).length}</td>
                  <td class="num"><b>${c.remaining_leave}</b></td>
                  <td data-sort-value="${esc(c.renewal_date || '')}">${esc(c.renewal_date || '-')}</td>
                  <td>${gate.requiresConfirmation ? `<span class="pill gold">Perlu Konfirmasi (${gate.daysUntilRenewal}h)</span>` : '<span class="pill green">Aktif</span>'}</td>
                  <td><button type="button" class="btn btn-sm btn-secondary ops-cuti-add-ct" data-id="${esc(c.id)}">+ Catat CT</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
      <div id="ops-cuti-pager">${buildOpsPaginationHtml(cutiPaged)}</div>
    </div>
  `;

  bindOpsPagination(host.querySelector('#ops-cuti-pager'), cutiPaged, (nextPage, nextSize) => {
    host.dataset.cutiPage = String(nextPage);
    host.dataset.cutiPageSize = String(nextSize);
    renderEmployeeExtensionsView(host, 'cuti', ctx);
  });

  host.querySelector('#ops-cuti-import')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-cuti-file')?.files?.[0];
    if (!file) {
      showInlineBanner(host, 'Pilih file Cuti.xlsx terlebih dahulu.', 'error');
      return;
    }
    const XLSX = await loadXlsx();
    const wb = XLSX.read(await file.arrayBuffer());
    const sh = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(sh, { header: 1, defval: '' });
    const parsed = parseCutiSpreadsheetRows(aoa, employees, state.settings, sh);
    if (ctx.isDemoMode) {
      state.cutiBalances = parsed.rows;
      saveDemoOpsState(state);
    } else if (parsed.rows.length) {
      const { error } = await ctx.supabase.from('employee_leave_balances').upsert(parsed.rows, { onConflict: 'employee_no,period_label' });
      if (error) {
        showInlineBanner(host, `Gagal menyimpan data cuti: ${formatAppError(error)}`, 'error');
        return;
      }
      invalidateOpsStateCache();
    }
    await renderEmployeeExtensionsView(host, 'cuti', ctx);
    showInlineBanner(host, `Import ${parsed.rows.length} baris Cuti selesai (${parsed.errors.length} baris error Excel dibersihkan).`, 'ok');
  });

  host.querySelectorAll('.ops-cuti-add-ct').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = state.cutiBalances.findIndex(x => x.id === btn.dataset.id);
      if (idx < 0) return;
      const row = { ...state.cutiBalances[idx] };
      if (Number(row.remaining_leave || 0) <= 0) {
        showInlineBanner(host, `Sisa cuti ${row.employee_name} sudah 0.`, 'warn');
        return;
      }
      const nextDate = new Date().toISOString().slice(0, 10);
      row.diambil_dates = [...(row.diambil_dates || []), nextDate];
      row.remaining_leave = Math.max(0, Number(row.annual_quota || 12) - Number(row.cuti_bersama_used || 6) - row.diambil_dates.length);
      state.cutiBalances[idx] = row;
      if (ctx.isDemoMode) saveDemoOpsState(state);
      else {
        const { error } = await ctx.supabase.from('employee_leave_balances').upsert(row);
        if (error) {
          showInlineBanner(host, `Gagal menyimpan pemakaian cuti: ${formatAppError(error)}`, 'error');
          return;
        }
        invalidateOpsStateCache();
      }
      await renderEmployeeExtensionsView(host, 'cuti', ctx);
    });
  });
}

// ============================================================================
// 4. STAFF ATTENDANCE MANAGEMENT (ADJUSTMENT CENTER) & STAFF REPORTS (ABSENSI + UANG MAKAN)
// ============================================================================
function getStaffEmployeesList(ctx, settings, entityFilter = 'ALL', includeDrivers = false) {
  return getAllKnownEmployees(ctx).filter(e => {
    if (/ADMIN/i.test(e.employee_no || '')) return false;
    if (!includeDrivers && isEligibleDriver(e, settings)) return false;
    if (entityFilter && entityFilter !== 'ALL') {
      if (normalizeCompanyEntity(e.company_entity || 'MITRA') !== entityFilter) return false;
    }
    return true;
  });
}

function getStaffCodeClass(code) {
  if (code === 'H') return 'stf-code-h';
  if (code === 'T' || code === 'PA' || code === 'DS') return 'stf-code-warn';
  if (code === 'A') return 'stf-code-danger';
  if (code === 'S' || code === 'I' || code === 'CT') return 'stf-code-info';
  if (code === 'L') return 'stf-code-off';
  return 'stf-code-muted';
}

export async function renderStaffManagementView(host, ctx) {
  const state = await loadOpsState(ctx);
  const periodKey = host.dataset.staffPeriod || getLocalCurrentMonthKey();
  const entityFilter = host.dataset.staffEntity || 'ALL';
  const statusFilter = host.dataset.staffStatus || 'ALL';
  const query = (host.dataset.staffQuery || '').trim().toLowerCase();

  const employees = getStaffEmployeesList(ctx, state.settings, entityFilter, false);
  const computed = processStaffAttendancePeriod({
    periodKey,
    employees,
    rawEvents: state.rawEvents,
    calendarDays: state.calendarDays,
    holidaySchedules: state.conditionalHolidays,
    leaveBalances: state.cutiBalances,
    existingReviews: state.staffReviews,
    mealOverrides: state.staffMealOverrides || [],
    settings: state.settings
  });

  if (!host.dataset.staffFocusDate) {
    host.dataset.staffFocusDate = resolveDefaultStaffFocusDate({
      windowDates: computed.window.dates,
      dayMeta: computed.window.dayMeta,
      rawEvents: state.rawEvents
    });
  }
  const focusDate = host.dataset.staffFocusDate || 'ALL';

  const attCfg = state.settings.attendance;
  const codebook = attCfg.codebook || DEFAULT_STAFF_CODEBOOK;
  const mealOvMap = new Map(
    (state.staffMealOverrides || [])
      .filter(m => m && m.employee_no && m.work_date)
      .map(m => [`${compactNik(m.employee_no)}|${m.work_date}`, m])
  );

  let filteredSummaries = computed.summaries;
  if (query) {
    filteredSummaries = filteredSummaries.filter(r =>
      String(r.employee_name || '').toLowerCase().includes(query) ||
      String(r.employee_no || '').toLowerCase().includes(query) ||
      String(r.department || '').toLowerCase().includes(query)
    );
  }
  if (statusFilter === 'PENDING') {
    filteredSummaries = filteredSummaries.filter(r =>
      focusDate === 'ALL'
        ? r.counts.PENDING > 0
        : r.days.some(d => d.work_date === focusDate && d.code === 'PERLU_PEMERIKSAAN_HR')
    );
  } else if (statusFilter === 'AUTO_FLAG') {
    filteredSummaries = filteredSummaries.filter(r =>
      focusDate === 'ALL'
        ? (r.counts.T > 0 || r.counts.PA > 0)
        : r.days.some(d => d.work_date === focusDate && (d.code === 'T' || d.code === 'PA' || d.ruleFlags?.length))
    );
  } else if (statusFilter === 'CONFIRMED') {
    filteredSummaries = filteredSummaries.filter(r =>
      focusDate === 'ALL'
        ? r.days.some(d => d.is_confirmed)
        : r.days.some(d => d.work_date === focusDate && d.is_confirmed)
    );
  }

  const totalPending = countPendingStaffForSelectedDate({ summaries: computed.summaries, focusDate });
  const totalAutoFlag = focusDate === 'ALL'
    ? computed.summaries.reduce((s, r) => s + r.counts.T + r.counts.PA, 0)
    : computed.summaries.filter(r => r.days.some(d => d.work_date === focusDate && (d.code === 'T' || d.code === 'PA'))).length;
  const totalConfirmed = focusDate === 'ALL'
    ? computed.summaries.reduce((s, r) => s + r.days.filter(d => d.is_confirmed).length, 0)
    : computed.summaries.filter(r => r.days.some(d => d.work_date === focusDate && d.is_confirmed)).length;

  const staffPage = Number(host.dataset.staffPage || 1) || 1;
  const staffSizeRaw = host.dataset.staffPageSize || '50';
  const staffSize = staffSizeRaw === 'all' ? 'all' : (Number(staffSizeRaw) || 50);
  const staffPaged = paginateRows(filteredSummaries, staffPage, staffSize);
  const empByNik = new Map(employees.map(e => [compactNik(e.employee_no), e]));

  // Lookup cache per NIK|Date for instant client-side row date changes
  const dayLookup = {};
  for (const sum of staffPaged.items) {
    const nk = compactNik(sum.employee_no);
    dayLookup[nk] = {};
    for (const d of sum.days) {
      const ov = mealOvMap.get(`${nk}|${d.work_date}`);
      dayLookup[nk][d.work_date] = {
        code: d.code,
        check_in: d.check_in || '',
        check_out: d.check_out || '',
        ruleFlags: d.ruleFlags || [],
        is_confirmed: Boolean(d.is_confirmed),
        mealMode: ov ? (ov.eligible ? 'allow' : 'deny') : 'auto',
        mealReason: ov?.reason || d.review_reason || ''
      };
    }
  }

  const codeSelectOptionsHtml = selectedCode => {
    const cleanSel = STAFF_ATTENDANCE_CODE_ORDER.includes(selectedCode) ? selectedCode : '';
    const promptOpt = !cleanSel ? '<option value="" selected disabled>-- Pilih Kode --</option>' : '';
    return promptOpt + STAFF_ATTENDANCE_CODE_ORDER.map(c =>
      `<option value="${c}" ${cleanSel === c ? 'selected' : ''}>${c} — ${esc(codebook[c] || c)}</option>`
    ).join('');
  };

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Staff Attendance Management</h2>
          </div>
          <div class="ops-actions">
            <input id="ops-staff-period" type="month" class="input" value="${esc(periodKey)}" aria-label="Pilih periode payroll staff">
            <select id="ops-staff-entity" class="input" aria-label="Filter entitas staff">
              <option value="ALL" ${entityFilter === 'ALL' ? 'selected' : ''}>Semua Perusahaan</option>
              <option value="MITRA" ${entityFilter === 'MITRA' ? 'selected' : ''}>PT. Mitra Binamandiri Makmur</option>
              <option value="REHOLZ" ${entityFilter === 'REHOLZ' ? 'selected' : ''}>PT. Radin Mitra Lestari</option>
            </select>
          </div>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field"><span>Cari Nama / NIK / Departemen</span>
            <input id="ops-staff-search" type="search" class="input" value="${esc(host.dataset.staffQuery || '')}" placeholder="Ketik nama atau NIK...">
          </label>
          <label class="ops-field"><span>Fokus Tanggal Penyesuaian</span>
            <select id="ops-staff-focus-date" class="input">
              <option value="ALL" ${focusDate === 'ALL' ? 'selected' : ''}>Semua Tanggal (Pilih per Karyawan)</option>
              ${computed.window.dayMeta.map(m => `<option value="${m.dateStr}" ${focusDate === m.dateStr ? 'selected' : ''}>${m.dateStr} (${m.dayShort})</option>`).join('')}
            </select>
          </label>
          <label class="ops-field"><span>Filter Status</span>
            <select id="ops-staff-status" class="input">
              <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>Semua Karyawan (${computed.summaries.length})</option>
              <option value="PENDING" ${statusFilter === 'PENDING' ? 'selected' : ''}>Perlu Penyesuaian HR</option>
              <option value="AUTO_FLAG" ${statusFilter === 'AUTO_FLAG' ? 'selected' : ''}>Terdeteksi T / PA</option>
              <option value="CONFIRMED" ${statusFilter === 'CONFIRMED' ? 'selected' : ''}>Sudah Disesuaikan Manual</option>
            </select>
          </label>
        </div>
      </div>

      <div class="kpi-grid ops-kpi-4">
        <div class="card kpi-card"><div class="kpi-label">Staff Non-Driver</div><div class="kpi-val">${computed.summaries.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Terlambat (T) / PA</div><div class="kpi-val">${totalAutoFlag}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Perlu Penyesuaian${focusDate !== 'ALL' ? ` (${esc(focusDate)})` : ''}</div><div class="kpi-val ${totalPending ? 'text-danger' : ''}">${totalPending}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Disesuaikan Manual</div><div class="kpi-val">${totalConfirmed}</div></div>
      </div>

      <div class="card ops-card">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>NIK</th>
                <th>Nama &amp; Jadwal</th>
                <th>Ringkasan Periode</th>
                <th>Tanggal</th>
                <th>Jam Masuk / Pulang</th>
                <th>Penyesuaian Kehadiran</th>
                <th>Uang Makan</th>
                <th>Catatan</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${staffPaged.items.length ? staffPaged.items.map(row => {
                const empObj = empByNik.get(compactNik(row.employee_no)) || row;
                const sch = resolveStaffWorkSchedule(empObj, getLocalTodayIso(), state.settings);
                const validDays = row.days.filter(d => d.code !== '-');
                const defaultDay = (focusDate !== 'ALL' ? validDays.find(d => d.work_date === focusDate) : null)
                  || validDays.find(d => d.code === 'PERLU_PEMERIKSAAN_HR' || d.code === 'T' || d.code === 'PA')
                  || validDays[0];
                const selDate = defaultDay?.work_date || computed.window.dates[0];
                const selDay = row.days.find(d => d.work_date === selDate) || {};
                const selOv = mealOvMap.get(`${compactNik(row.employee_no)}|${selDate}`);
                const mealMode = selOv ? (selOv.eligible ? 'allow' : 'deny') : 'auto';
                const noteVal = selOv?.reason || selDay.review_reason || '';
                const jamLabel = (selDay.check_in || selDay.check_out)
                  ? `${selDay.check_in || '--:--'} – ${selDay.check_out || '--:--'}`
                  : 'Belum ada tap';

                return `
                  <tr data-staff-nik="${esc(row.employee_no)}">
                    <td class="nowrap"><code>${esc(row.employee_no)}</code></td>
                    <td style="min-width:210px">
                      <b>${esc(row.employee_name)}</b>
                      <div class="ops-meta-line">${esc(normalizeCompanyEntity(empObj.company_entity || ''))} · ${esc(sch.homeBase)} · ${esc(sch.startTime)}–${esc(sch.endTime)}</div>
                    </td>
                    <td class="nowrap stf-summary-cell" style="font-variant-numeric:tabular-nums">
                      H:${row.counts.H} · T:${row.counts.T} · PA:${row.counts.PA} · S:${row.counts.S} · I:${row.counts.I} · A:${row.counts.A} · CT:${row.counts.CT} · DS:${row.counts.DS}
                    </td>
                    <td>
                      <select class="input ops-rev-date" style="min-width:170px" data-nik="${esc(row.employee_no)}" aria-label="Pilih tanggal untuk ${esc(row.employee_name)}">
                        ${validDays.map(d => {
                          const tag = d.code === 'PERLU_PEMERIKSAAN_HR' ? 'Belum' : d.code;
                          return `<option value="${d.work_date}" ${selDate === d.work_date ? 'selected' : ''}>${d.work_date} (${d.dayShort}) · ${tag}${d.is_confirmed ? ' ✓' : ''}</option>`;
                        }).join('')}
                      </select>
                    </td>
                    <td class="nowrap ops-rev-punch" data-nik="${esc(row.employee_no)}" style="font-variant-numeric:tabular-nums">
                      <span>${esc(jamLabel)}</span>${selDay.ruleFlags?.length ? `<div class="ops-meta-line">Aturan: ${esc(selDay.ruleFlags.join(' + '))}</div>` : ''}
                    </td>
                    <td>
                      <select class="input ops-rev-code" style="min-width:185px" data-nik="${esc(row.employee_no)}" aria-label="Pilih kode kehadiran untuk ${esc(row.employee_name)}">
                        ${codeSelectOptionsHtml(selDay.code)}
                      </select>
                    </td>
                    <td>
                      <select class="input ops-rev-meal" style="min-width:165px" data-nik="${esc(row.employee_no)}" aria-label="Status uang makan untuk ${esc(row.employee_name)}">
                        <option value="auto" ${mealMode === 'auto' ? 'selected' : ''}>Auto (Sesuai Jam)</option>
                        <option value="allow" ${mealMode === 'allow' ? 'selected' : ''}>Dapat (Manual)</option>
                        <option value="deny" ${mealMode === 'deny' ? 'selected' : ''}>Tidak Dapat (Manual)</option>
                      </select>
                    </td>
                    <td>
                      <input type="text" class="input ops-rev-note" style="min-width:150px" data-nik="${esc(row.employee_no)}" value="${esc(noteVal)}" placeholder="Catatan / alasan">
                    </td>
                    <td>
                      <button type="button" class="btn btn-sm btn-primary ops-rev-confirm" data-nik="${esc(row.employee_no)}">Simpan</button>
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="9" class="empty">Tidak ada data karyawan sesuai filter saat ini.</td></tr>'}
            </tbody>
          </table>
        </div>
        <div id="ops-staff-pager">${buildOpsPaginationHtml(staffPaged)}</div>
      </div>
    </div>
  `;

  bindOpsPagination(host.querySelector('#ops-staff-pager'), staffPaged, (nextPage, nextSize) => {
    host.dataset.staffPage = String(nextPage);
    host.dataset.staffPageSize = String(nextSize);
    renderStaffManagementView(host, ctx);
  });

  host.querySelector('#ops-staff-period')?.addEventListener('change', e => {
    host.dataset.staffPeriod = e.target.value || getLocalCurrentMonthKey();
    delete host.dataset.staffFocusDate;
    host.dataset.staffPage = '1';
    renderStaffManagementView(host, ctx);
  });

  host.querySelector('#ops-staff-entity')?.addEventListener('change', e => {
    host.dataset.staffEntity = e.target.value || 'ALL';
    host.dataset.staffPage = '1';
    renderStaffManagementView(host, ctx);
  });

  host.querySelector('#ops-staff-status')?.addEventListener('change', e => {
    host.dataset.staffStatus = e.target.value || 'ALL';
    host.dataset.staffPage = '1';
    renderStaffManagementView(host, ctx);
  });

  host.querySelector('#ops-staff-focus-date')?.addEventListener('change', e => {
    host.dataset.staffFocusDate = e.target.value || 'ALL';
    host.dataset.staffPage = '1';
    renderStaffManagementView(host, ctx);
  });

  let searchTimer = null;
  host.querySelector('#ops-staff-search')?.addEventListener('input', e => {
    host.dataset.staffQuery = e.target.value || '';
    host.dataset.staffPage = '1';
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => renderStaffManagementView(host, ctx), 180);
  });

  // Sync row inputs live when per-row date changes
  host.querySelectorAll('.ops-rev-date').forEach(sel => {
    sel.addEventListener('change', () => {
      const nik = sel.dataset.nik;
      const tr = sel.closest('tr');
      const dInfo = dayLookup[compactNik(nik)]?.[sel.value];
      if (!tr || !dInfo) return;
      const codeSel = tr.querySelector('.ops-rev-code');
      const mealSel = tr.querySelector('.ops-rev-meal');
      const noteInp = tr.querySelector('.ops-rev-note');
      const punchCell = tr.querySelector('.ops-rev-punch');
      if (codeSel) codeSel.innerHTML = codeSelectOptionsHtml(dInfo.code);
      if (mealSel) mealSel.value = dInfo.mealMode || 'auto';
      if (noteInp) noteInp.value = dInfo.mealReason || '';
      if (punchCell) {
        const jam = (dInfo.check_in || dInfo.check_out) ? `${dInfo.check_in || '--:--'} – ${dInfo.check_out || '--:--'}` : 'Belum ada tap';
        punchCell.innerHTML = `<span>${esc(jam)}</span>${dInfo.ruleFlags?.length ? `<div class="ops-meta-line">Aturan: ${esc(dInfo.ruleFlags.join(' + '))}</div>` : ''}`;
      }
    });
  });

  host.querySelectorAll('.ops-rev-confirm').forEach(btn => {
    btn.addEventListener('click', async () => {
      const nik = btn.dataset.nik;
      const tr = btn.closest('tr');
      const dateSel = tr?.querySelector('.ops-rev-date');
      const codeSel = tr?.querySelector('.ops-rev-code');
      const mealSel = tr?.querySelector('.ops-rev-meal');
      const noteInp = tr?.querySelector('.ops-rev-note');
      const workDate = dateSel?.value;
      const finalCode = normalizeStaffAttendanceCode(codeSel?.value || '');
      const mealMode = mealSel?.value || 'auto';
      const noteText = noteInp?.value?.trim() || '';

      if (!workDate || !STAFF_ATTENDANCE_CODE_ORDER.includes(finalCode)) {
        showInlineBanner(host, 'Pilih kode kehadiran yang valid dari dropdown sebelum menyimpan.', 'error');
        return;
      }

      const empObj = empByNik.get(compactNik(nik));
      const rev = {
        id: `rev-${compactNik(nik)}-${workDate}`,
        period_key: periodKey,
        employee_no: nik,
        work_date: workDate,
        final_code: finalCode,
        reason: noteText || `Penyesuaian HR (${finalCode})`,
        is_confirmed: true,
        confirmed_by: ctx.profile?.username || 'ADMIN',
        confirmed_at: new Date().toISOString()
      };

      const mealOvId = `meal-${compactNik(nik)}-${workDate}`;
      const mealRow = mealMode === 'auto'
        ? null
        : {
            id: mealOvId,
            employee_no: nik,
            employee_name: empObj?.full_name || nik,
            work_date: workDate,
            eligible: mealMode === 'allow',
            reason: noteText || (mealMode === 'allow' ? 'Adjust Manual: Dapat' : 'Adjust Manual: Tidak Dapat'),
            updated_at: new Date().toISOString()
          };

      if (ctx.isDemoMode) {
        const idx = state.staffReviews.findIndex(r => compactNik(r.employee_no) === compactNik(nik) && r.work_date === workDate);
        if (idx >= 0) state.staffReviews[idx] = rev;
        else state.staffReviews.push(rev);

        state.staffMealOverrides = (state.staffMealOverrides || []).filter(
          m => !(compactNik(m.employee_no) === compactNik(nik) && m.work_date === workDate)
        );
        if (mealRow) state.staffMealOverrides.push(mealRow);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('staff_attendance_reviews').upsert(rev, { onConflict: 'employee_no,work_date' });
        if (error) {
          showInlineBanner(host, `Gagal menyimpan penyesuaian absensi: ${formatAppError(error)}`, 'error');
          return;
        }
        if (mealRow) {
          await ctx.supabase.from('staff_meal_overrides').upsert(mealRow, { onConflict: 'employee_no,work_date' });
        } else {
          await ctx.supabase.from('staff_meal_overrides').delete().eq('id', mealOvId);
        }
        invalidateOpsStateCache();
      }
      await renderStaffManagementView(host, ctx);
      showInlineBanner(host, `Penyesuaian ${empObj?.full_name || nik} (${workDate}) disimpan: ${finalCode}${mealRow ? ` · Uang Makan: ${mealRow.eligible ? 'Dapat' : 'Tidak Dapat'}` : ''}.`, 'ok');
    });
  });
}

export async function renderStaffReportsView(host, ctx) {
  const state = await loadOpsState(ctx);
  const attCfg = state.settings.attendance;
  const codebook = attCfg.codebook || DEFAULT_STAFF_CODEBOOK;
  const activeCard = host.dataset.staffRepCard || 'absensi';
  const periodKey = host.dataset.staffRepPeriod || getLocalCurrentMonthKey();
  const mealAnchor = host.dataset.staffMealAnchor || getLocalTodayIso();
  const entityFilter = host.dataset.staffRepEntity || 'ALL';
  const query = (host.dataset.staffRepQuery || '').trim().toLowerCase();

  const employeesAll = getStaffEmployeesList(ctx, state.settings, entityFilter, false);
  const filteredEmployees = query
    ? employeesAll.filter(e =>
        String(e.full_name || '').toLowerCase().includes(query) ||
        String(e.employee_no || '').toLowerCase().includes(query) ||
        String(e.department || '').toLowerCase().includes(query)
      )
    : employeesAll;

  const totalCols = attCfg.includeHInReportTotals && !attCfg.staffReportTotalColumns.includes('H')
    ? ['H', ...attCfg.staffReportTotalColumns]
    : [...attCfg.staffReportTotalColumns];

  const computed = processStaffAttendancePeriod({
    periodKey,
    employees: filteredEmployees,
    rawEvents: state.rawEvents,
    calendarDays: state.calendarDays,
    holidaySchedules: state.conditionalHolidays,
    leaveBalances: state.cutiBalances,
    existingReviews: state.staffReviews,
    mealOverrides: state.staffMealOverrides || [],
    settings: state.settings
  });

  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: mealAnchor,
    employees: filteredEmployees,
    rawEvents: state.rawEvents,
    calendarDays: state.calendarDays,
    holidaySchedules: state.conditionalHolidays,
    existingReviews: state.staffReviews,
    mealOverrides: state.staffMealOverrides || [],
    settings: state.settings
  });

  const absTotals = {};
  totalCols.forEach(c => {
    absTotals[c] = computed.summaries.reduce((s, r) => s + Number(r.counts?.[c] || 0), 0);
  });

  const buildAbsensiTableHtml = ({ forPrint = false } = {}) => {
    const cls = forPrint ? 'stf-print-table' : 'stf-matrix-table';
    return `
      <table class="${cls}">
        <thead>
          <tr>
            <th rowspan="2" class="${forPrint ? 'l' : 'stf-sticky-name l'}">Nama</th>
            <th rowspan="2" class="${forPrint ? '' : 'stf-sticky-nik'}">NIK</th>
            <th colspan="${computed.window.dayMeta.length}">Tanggal (${esc(computed.window.startDate)} s/d ${esc(computed.window.endDate)})</th>
            <th colspan="${totalCols.length}">Total</th>
          </tr>
          <tr>
            ${computed.window.dayMeta.map(m => `<th title="${m.dateStr} (${m.dayShort})" class="${m.isSunday ? (forPrint ? 'stf-print-sun' : 'stf-col-sun') : ''}">${m.dayNum}</th>`).join('')}
            ${totalCols.map(c => `<th class="stf-tot-th">${esc(c)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${computed.summaries.length ? computed.summaries.map(r => `
            <tr>
              <td class="${forPrint ? 'l' : 'stf-sticky-name l'}"><b>${esc(r.employee_name)}</b></td>
              <td class="${forPrint ? '' : 'stf-sticky-nik nowrap'}"><code>${esc(r.employee_no)}</code></td>
              ${r.days.map(d => {
                const disp = d.code === 'PERLU_PEMERIKSAAN_HR' ? '' : (d.code || '');
                const bgCls = d.isHoliday
                  ? (forPrint ? 'stf-print-hol' : 'stf-col-hol')
                  : (d.isSunday ? (forPrint ? 'stf-print-sun' : 'stf-col-sun') : '');
                return `<td class="${bgCls} ${getStaffCodeClass(disp)}" title="${esc(`${d.work_date} · ${disp || 'Belum diisi'}`)}">${esc(disp || '-')}</td>`;
              }).join('')}
              ${totalCols.map(c => `<td class="num stf-tot-td">${r.counts[c] || 0}</td>`).join('')}
            </tr>
          `).join('') : `<tr><td colspan="${2 + computed.window.dayMeta.length + totalCols.length}" class="empty">Tidak ada data staff.</td></tr>`}
        </tbody>
        ${computed.summaries.length ? `
          <tfoot>
            <tr>
              <th colspan="2" class="l">TOTAL</th>
              <th colspan="${computed.window.dayMeta.length}"></th>
              ${totalCols.map(c => `<th class="num">${absTotals[c] || 0}</th>`).join('')}
            </tr>
          </tfoot>
        ` : ''}
      </table>
    `;
  };

  const groupedMeal = groupMealReportByDepartment(mealRep);
  const selectedMealDept = host.dataset.staffMealDept || 'ALL';
  const visibleMealDepts = selectedMealDept === 'ALL'
    ? groupedMeal.departments
    : groupedMeal.departments.filter(d => d.department === selectedMealDept);

  const buildMealTableHtml = ({
    rows = mealRep.rows,
    dailyTotals = mealRep.dailyTotals,
    totalEligibleDays = mealRep.grandTotalEligibleDays,
    totalAmount = mealRep.grandTotalAmount,
    totalEkstraMealAmount = mealRep.grandTotalEkstraMealAmount,
    totalCombinedAmount = mealRep.grandTotalCombinedAmount,
    totalLabel = 'TOTAL',
    includeDepartmentCol = false,
    forPrint = false
  } = {}) => {
    const cls = forPrint ? 'stf-print-table' : 'stf-meal-table';
    const fixedCols = includeDepartmentCol ? 4 : 3;
    return `
      <table class="${cls}">
        <thead>
          <tr>
            <th style="width:34px">No</th>
            <th class="l">Nama</th>
            <th>NIK</th>
            ${includeDepartmentCol ? '<th class="l">Departemen</th>' : ''}
            ${mealRep.window.dayMeta.map(m => `
              <th class="${m.isSunday ? (forPrint ? 'stf-print-sun' : 'stf-col-sun') : ''}">
                ${esc(m.dayShort)}<br><small>${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}</small>
              </th>
            `).join('')}
            <th class="num">Total Hari</th>
            <th class="num">Uang Makan</th>
            <th class="num">Ekstra Meal</th>
            <th class="num">Total Terima</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length ? rows.map((r, idx) => {
            const exBadge = r.mealException
              ? (r.mealException.mode === 'custom_amount'
                  ? `<br><small class="pill blue" title="${esc(r.mealException.reason || 'Tarif Uang Makan Khusus')}">Tarif Khusus (${fmtIdr(r.mealException.weekdayAmount)}/${fmtIdr(r.mealException.saturdayAmount)})</small>`
                  : `<br><small class="pill danger" title="${esc(r.mealException.reason || 'Tidak Dapat Uang Makan')}">Dikecualikan (Rp 0)</small>`)
              : '';
            return `
            <tr>
              <td>${idx + 1}</td>
              <td class="l"><b>${esc(r.employee_name)}</b>${exBadge}</td>
              <td class="nowrap"><code>${esc(r.employee_no)}</code></td>
              ${includeDepartmentCol ? `<td class="l nowrap">${esc(r.department || '-')}</td>` : ''}
              ${r.days.map(d => {
                const bgCls = d.isOffDay ? (forPrint ? 'stf-print-sun' : 'stf-col-sun') : '';
                const tapHint = d.check_in || d.check_out
                  ? `<br><small>${esc((d.check_in || '--:--').slice(0, 5))}${d.check_out ? `–${esc(d.check_out.slice(0, 5))}` : ''}</small>`
                  : '';
                const emHint = d.ekstraMealAmount > 0 ? `<br><small>+EM ${d.ekstraMealAmount.toLocaleString('id-ID')}</small>` : '';
                const mainText = d.eligible
                  ? `${d.amount.toLocaleString('id-ID')}${tapHint}${emHint}`
                  : (d.check_in || d.check_out ? `0${tapHint}${emHint}` : `${esc(d.attCode || '-')}${emHint}`);
                const titleTip = `${d.reason}${d.ekstraMealAmount > 0 ? ` | Ekstra Meal OT (${d.overtimeHours}j): ${fmtIdr(d.ekstraMealAmount)}` : ''}`;
                return `<td class="${bgCls} ${d.eligible || d.ekstraMealAmount > 0 ? 'stf-meal-yes' : 'stf-meal-no'}" title="${esc(titleTip)}">${mainText}</td>`;
              }).join('')}
              <td class="num"><b>${r.totalEligibleDays}</b></td>
              <td class="num nowrap">${fmtIdr(r.totalAmount)}</td>
              <td class="num nowrap">${fmtIdr(r.totalEkstraMealAmount || 0)}</td>
              <td class="num nowrap"><b>${fmtIdr(r.totalCombinedAmount ?? r.totalAmount)}</b></td>
            </tr>`;
          }).join('') : `<tr><td colspan="${fixedCols + 4 + mealRep.window.dayMeta.length}" class="empty">Tidak ada data staff.</td></tr>`}
        </tbody>
        ${rows.length ? `
          <tfoot>
            <tr>
              <th colspan="${fixedCols}" class="l">${esc(totalLabel)}</th>
              ${dailyTotals.map(dt => `<th>${dt.eligibleCount}</th>`).join('')}
              <th class="num">${totalEligibleDays}</th>
              <th class="num nowrap">${fmtIdr(totalAmount)}</th>
              <th class="num nowrap">${fmtIdr(totalEkstraMealAmount || 0)}</th>
              <th class="num nowrap">${fmtIdr(totalCombinedAmount ?? totalAmount)}</th>
            </tr>
          </tfoot>
        ` : ''}
      </table>
    `;
  };

  const legendHtml = STAFF_ATTENDANCE_CODE_ORDER
    .map(c => `<span><b>${c}</b> = ${esc(codebook[c] || c)}</span>`)
    .join('');

  const deptCardsHtml = visibleMealDepts.length
    ? visibleMealDepts.map(dept => `
        <div class="card ops-card stf-meal-dept-card" data-meal-dept="${esc(dept.department)}">
          <div class="drv-upah-toolbar" style="margin-bottom:10px">
            <div>
              <h3>DEPARTEMEN: ${esc(dept.department)}</h3>
              <p class="ops-sub">${dept.rows.length} karyawan · ${dept.totalEligibleDays} hari layak · Uang Makan: ${fmtIdr(dept.totalAmount)} · Ekstra Meal: ${fmtIdr(dept.totalEkstraMealAmount)} · <b>Total Terima: ${fmtIdr(dept.totalCombinedAmount)}</b></p>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-sm btn-secondary ops-meal-print-one-dept" data-dept="${esc(dept.department)}">Print Dept Ini</button>
            </div>
          </div>
          <div class="table-wrap">
            ${buildMealTableHtml({
              rows: dept.rows,
              dailyTotals: dept.dailyTotals,
              totalEligibleDays: dept.totalEligibleDays,
              totalAmount: dept.totalAmount,
              totalEkstraMealAmount: dept.totalEkstraMealAmount,
              totalCombinedAmount: dept.totalCombinedAmount,
              totalLabel: `SUBTOTAL ${dept.department}`,
              includeDepartmentCol: false,
              forPrint: false
            })}
          </div>
        </div>
      `).join('')
    : `<div class="card ops-card"><p class="ops-empty-hint">Tidak ada data staff pada departemen yang dipilih.</p></div>`;

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Staff Reports</h2>
          </div>
          <div class="ops-actions">
            <select id="ops-srep-entity" class="input" aria-label="Filter perusahaan laporan staff">
              <option value="ALL" ${entityFilter === 'ALL' ? 'selected' : ''}>Semua Perusahaan</option>
              <option value="MITRA" ${entityFilter === 'MITRA' ? 'selected' : ''}>PT. Mitra Binamandiri Makmur</option>
              <option value="REHOLZ" ${entityFilter === 'REHOLZ' ? 'selected' : ''}>PT. Radin Mitra Lestari</option>
            </select>
            <input id="ops-srep-search" type="search" class="input" value="${esc(host.dataset.staffRepQuery || '')}" placeholder="Cari Nama / NIK...">
            ${activeCard === 'absensi'
              ? '<button type="button" class="btn btn-secondary" id="ops-srep-print">Cetak / PDF</button>'
              : `<button type="button" class="btn btn-secondary" id="ops-srep-print-dept">Print Per Departemen</button>
                 <button type="button" class="btn btn-secondary" id="ops-srep-print-global">Print Global</button>`}
            <button type="button" class="btn btn-primary" id="ops-srep-xlsx">Download Excel</button>
          </div>
        </div>

        <div class="drv-report-cards">
          <button type="button" class="drv-report-card ${activeCard === 'absensi' ? 'is-active' : ''}" data-staff-card="absensi">
            <div class="drv-report-card-eyebrow">LAPORAN 1</div>
            <div class="drv-report-card-title">Report Absensi Staff</div>
            <div class="drv-report-card-meta">Periode ${esc(computed.window.startDate)} s/d ${esc(computed.window.endDate)} · Kode H, S, I, A, T, PA, CT, L, DS</div>
          </button>
          <button type="button" class="drv-report-card ${activeCard === 'uang_makan' ? 'is-active' : ''}" data-staff-card="uang_makan">
            <div class="drv-report-card-eyebrow">LAPORAN 2</div>
            <div class="drv-report-card-title">Report Uang Makan &amp; Ekstra Meal</div>
            <div class="drv-report-card-meta">${esc(mealRep.window.label)} · ${groupedMeal.departments.length} Departemen</div>
          </button>
        </div>
      </div>

      ${activeCard === 'absensi' ? `
        <div class="card ops-card">
          <div class="drv-upah-toolbar">
            <div>
              <h3>1. Report Absensi Staff — ${esc(computed.window.startDate)} s/d ${esc(computed.window.endDate)}</h3>
              <div class="stf-legend-row">${legendHtml}</div>
            </div>
            <div class="ops-actions">
              <input id="ops-srep-period" type="month" class="input" value="${esc(periodKey)}" aria-label="Pilih periode payroll absensi staff">
            </div>
          </div>
          <div class="table-wrap stf-matrix-wrap">
            ${buildAbsensiTableHtml({ forPrint: false })}
          </div>
        </div>
      ` : `
        <div class="card ops-card">
          <div class="drv-upah-toolbar">
            <div>
              <h3>2. Report Uang Makan Staff (Per Departemen) — ${esc(mealRep.window.label)}</h3>
            </div>
            <div class="ops-actions">
              <select id="ops-meal-dept-filter" class="input" aria-label="Filter departemen uang makan">
                <option value="ALL" ${selectedMealDept === 'ALL' ? 'selected' : ''}>Semua Departemen (${groupedMeal.departments.length})</option>
                ${groupedMeal.departments.map(d => `<option value="${esc(d.department)}" ${selectedMealDept === d.department ? 'selected' : ''}>${esc(d.department)} (${d.rows.length})</option>`).join('')}
              </select>
              <button type="button" class="btn btn-sm btn-secondary" id="ops-meal-prev">&lt; Minggu Sebelumnya</button>
              <input id="ops-meal-anchor" type="date" class="input" value="${esc(mealRep.window.startDate)}" aria-label="Pilih tanggal minggu uang makan">
              <button type="button" class="btn btn-sm btn-secondary" id="ops-meal-next">Minggu Berikutnya &gt;</button>
            </div>
          </div>

          <div class="kpi-grid ops-kpi-4" style="margin-top:12px">
            <div class="card kpi-card"><div class="kpi-label">Karyawan Staff (${mealRep.grandTotalEligibleDays} Hari Layak)</div><div class="kpi-val">${mealRep.rows.length}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Total Uang Makan Reguler</div><div class="kpi-val">${fmtIdr(mealRep.grandTotalAmount)}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Total Ekstra Meal OT</div><div class="kpi-val">${fmtIdr(mealRep.grandTotalEkstraMealAmount || 0)}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Grand Total Terima</div><div class="kpi-val">${fmtIdr(mealRep.grandTotalCombinedAmount ?? mealRep.grandTotalAmount)}</div></div>
          </div>
        </div>
        ${deptCardsHtml}
      `}
    </div>
  `;

  host.querySelectorAll('[data-staff-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.staffRepCard = btn.dataset.staffCard;
      renderStaffReportsView(host, ctx);
    });
  });

  host.querySelector('#ops-srep-period')?.addEventListener('change', e => {
    host.dataset.staffRepPeriod = e.target.value || getLocalCurrentMonthKey();
    renderStaffReportsView(host, ctx);
  });

  host.querySelector('#ops-srep-entity')?.addEventListener('change', e => {
    host.dataset.staffRepEntity = e.target.value || 'ALL';
    renderStaffReportsView(host, ctx);
  });

  host.querySelector('#ops-meal-dept-filter')?.addEventListener('change', e => {
    host.dataset.staffMealDept = e.target.value || 'ALL';
    renderStaffReportsView(host, ctx);
  });

  let repSearchTimer = null;
  host.querySelector('#ops-srep-search')?.addEventListener('input', e => {
    host.dataset.staffRepQuery = e.target.value || '';
    clearTimeout(repSearchTimer);
    repSearchTimer = setTimeout(() => renderStaffReportsView(host, ctx), 180);
  });

  host.querySelector('#ops-meal-anchor')?.addEventListener('change', e => {
    if (e.target.value) {
      host.dataset.staffMealAnchor = e.target.value;
      renderStaffReportsView(host, ctx);
    }
  });
  host.querySelector('#ops-meal-prev')?.addEventListener('click', () => {
    host.dataset.staffMealAnchor = shiftIsoDate(mealRep.window.startDate, -7);
    renderStaffReportsView(host, ctx);
  });
  host.querySelector('#ops-meal-next')?.addEventListener('click', () => {
    host.dataset.staffMealAnchor = shiftIsoDate(mealRep.window.startDate, 7);
    renderStaffReportsView(host, ctx);
  });

  host.querySelector('#ops-srep-xlsx')?.addEventListener('click', async () => {
    if (activeCard === 'absensi') {
      const aoa = [
        ['Nama', 'NIK', ...computed.window.dayMeta.map(m => `${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}`), ...totalCols],
        ...computed.summaries.map(r => [
          r.employee_name,
          r.employee_no,
          ...r.days.map(d => (d.code === 'PERLU_PEMERIKSAAN_HR' ? '' : (d.code || ''))),
          ...totalCols.map(c => r.counts[c] || 0)
        ])
      ];
      await exportSheetXlsx(`Report_Absensi_Staff_${periodKey}.xlsx`, 'Report Absensi', aoa);
    } else {
      const XLSX = await loadXlsx();
      const wb = XLSX.utils.book_new();
      const deptDayHdr = mealRep.window.dayMeta.map(m => `${m.dayShort} ${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}`);
      const perDeptAoa = [
        ['Departemen', 'No', 'Nama', 'NIK', ...deptDayHdr, 'Total Hari', 'Uang Makan (Rp)', 'Ekstra Meal OT (Rp)', 'Total Diterima (Rp)']
      ];
      for (const dept of groupedMeal.departments) {
        dept.rows.forEach((r, i) => {
          perDeptAoa.push([
            dept.department,
            i + 1,
            r.employee_name,
            r.employee_no,
            ...r.days.map(d => (d.amount || 0) + (d.ekstraMealAmount || 0)),
            r.totalEligibleDays,
            r.totalAmount,
            r.totalEkstraMealAmount || 0,
            r.totalCombinedAmount ?? r.totalAmount
          ]);
        });
        perDeptAoa.push([
          `SUBTOTAL ${dept.department}`,
          '',
          `${dept.rows.length} staff`,
          '',
          ...dept.dailyTotals.map(dt => dt.totalCombinedAmount || 0),
          dept.totalEligibleDays,
          dept.totalAmount,
          dept.totalEkstraMealAmount || 0,
          dept.totalCombinedAmount || 0
        ]);
      }
      const wsDept = XLSX.utils.aoa_to_sheet(perDeptAoa);
      XLSX.utils.book_append_sheet(wb, wsDept, 'Per Departemen');

      const rekapAoa = [
        ['Departemen', 'Jumlah Staff', 'Total Hari Layak', 'Uang Makan Reguler (Rp)', 'Ekstra Meal OT (Rp)', 'Total Diterima (Rp)'],
        ...groupedMeal.departments.map(d => [
          d.department,
          d.rows.length,
          d.totalEligibleDays,
          d.totalAmount,
          d.totalEkstraMealAmount || 0,
          d.totalCombinedAmount || 0
        ]),
        [
          'GRAND TOTAL',
          mealRep.rows.length,
          mealRep.grandTotalEligibleDays,
          mealRep.grandTotalAmount,
          mealRep.grandTotalEkstraMealAmount || 0,
          mealRep.grandTotalCombinedAmount ?? mealRep.grandTotalAmount
        ]
      ];
      const wsRekap = XLSX.utils.aoa_to_sheet(rekapAoa);
      XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap Departemen');
      XLSX.writeFile(wb, `Report_Uang_Makan_${mealRep.window.startDate}_${mealRep.window.endDate}.xlsx`);
    }
  });

  const buildMealPrintSheetHtml = ({ deptObj = null } = {}) => {
    const companyLabel = entityFilter === 'REHOLZ'
      ? 'PT. RADIN MITRA LESTARI'
      : 'PT. MITRA BINAMANDIRI MAKMUR';
    if (!deptObj) {
      return buildStaffMealGlobalPrintSheetHtml({
        mealRep,
        groupedMeal,
        settings: state.settings,
        companyLabel
      });
    }
    const stfSig = state.settings.driver.signatories.staffReport || state.settings.driver.signatories.summary;
    const loc = state.settings.driver.reportLocationLabel || 'PASURUAN';
    return `
      <div class="stf-pdf-sheet pkwt-print-sheet">
        <div class="drv-pdf-header">
          <div>${esc(companyLabel)}</div>
          <div>REPORT UANG MAKAN &amp; EKSTRA MEAL STAFF — ${esc(deptObj.department)}</div>
          <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(mealRep.window.label)}</div>
          <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">DEPARTEMEN</span>: ${esc(deptObj.department)} (${deptObj.rows.length} STAFF)</div>
        </div>
        ${buildMealTableHtml({
          rows: deptObj.rows,
          dailyTotals: deptObj.dailyTotals,
          totalEligibleDays: deptObj.totalEligibleDays,
          totalAmount: deptObj.totalAmount,
          totalEkstraMealAmount: deptObj.totalEkstraMealAmount,
          totalCombinedAmount: deptObj.totalCombinedAmount,
          totalLabel: `TOTAL ${deptObj.department}`,
          includeDepartmentCol: false,
          forPrint: true
        })}
        ${renderTwoSignatoriesHtml(stfSig, loc, mealRep.window.endDate)}
      </div>
    `;
  };

  host.querySelector('#ops-srep-print')?.addEventListener('click', () => {
    const stfSig = state.settings.driver.signatories.staffReport || state.settings.driver.signatories.summary;
    const loc = state.settings.driver.reportLocationLabel || 'PASURUAN';
    const sheetHtml = `
      <div class="stf-pdf-sheet pkwt-print-sheet">
        <div class="drv-pdf-header">
          <div>PT. MITRA BINAMANDIRI MAKMUR</div>
          <div>REPORT ABSENSI STAFF</div>
          <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(computed.window.startDate)} s/d ${esc(computed.window.endDate)}</div>
        </div>
        ${buildAbsensiTableHtml({ forPrint: true })}
        <div class="stf-print-legend">${legendHtml}</div>
        ${renderTwoSignatoriesHtml(stfSig, loc, computed.window.endDate)}
      </div>
    `;
    openDomPrintPreview({
      title: `Report Absensi Staff — ${periodKey}`,
      pagesHtml: sheetHtml,
      landscape: true
    });
  });

  host.querySelector('#ops-srep-print-dept')?.addEventListener('click', () => {
    if (!visibleMealDepts.length) {
      showInlineBanner(host, 'Tidak ada data departemen untuk dicetak.', 'warn');
      return;
    }
    const pagesHtml = visibleMealDepts.map(dept => buildMealPrintSheetHtml({ deptObj: dept })).join('');
    openDomPrintPreview({
      title: `Report Uang Makan Per Departemen — ${mealRep.window.startDate} s/d ${mealRep.window.endDate}`,
      pagesHtml,
      landscape: true
    });
  });

  host.querySelector('#ops-srep-print-global')?.addEventListener('click', () => {
    openDomPrintPreview({
      title: `Report Uang Makan Staff (Global) — ${mealRep.window.startDate} s/d ${mealRep.window.endDate}`,
      pagesHtml: buildMealPrintSheetHtml({ deptObj: null }),
      landscape: true
    });
  });

  host.addEventListener('click', event => {
    const deptBtn = event.target.closest('.ops-meal-print-one-dept');
    if (!deptBtn) return;
    const deptName = deptBtn.dataset.dept;
    const deptObj = groupedMeal.departments.find(d => d.department === deptName);
    if (!deptObj) return;
    openDomPrintPreview({
      title: `Report Uang Makan ${deptObj.department} — ${mealRep.window.startDate} s/d ${mealRep.window.endDate}`,
      pagesHtml: buildMealPrintSheetHtml({ deptObj }),
      landscape: true
    });
  });
}

// ============================================================================
// 5. DRIVERS: MANUAL SCHEDULE, ATTENDANCE RECONCILIATION & REPORTS
// ============================================================================
export async function renderDriverScheduleView(host, ctx) {
  const state = await loadOpsState(ctx);
  const allEmployees = getAllKnownEmployees(ctx);
  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const driverList = eligibleDrivers.length ? eligibleDrivers : getEligibleDrivers(SEED_DRIVERS, state.settings);
  const validation = validateDriverSchedules(state.driverSchedules, allEmployees, state.settings);
  const drvCfg = state.settings.driver;

  document.getElementById('ops-ds-modal')?.remove();

  host.innerHTML = `
    <div class="ops-stack">
      ${validation.conflicts.length || validation.nikWarnings.length ? `
        <div class="ops-flash-banner ops-flash-warn" role="alert">
          <b>Peringatan Validasi:</b> ${validation.conflicts.length} konflik jam bentrok, ${validation.nikWarnings.length} catatan NIK.
          ${validation.conflicts.map(c => `<div>• ${esc(c.message)}</div>`).join('')}
          ${validation.nikWarnings.map(w => `<div>• ${esc(w.message)}</div>`).join('')}
        </div>
      ` : ''}

      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Daftar Jadwal Manual Driver (${state.driverSchedules.length})</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-ds-open-modal">+ Tambah Jadwal</button>
          </div>
        </div>

        <div class="table-wrap" style="margin-top:12px">
          <table>
            <thead>
              <tr><th>Tanggal</th><th>Driver</th><th>Departemen</th><th>Rincian Kegiatan &amp; Estimasi Jam</th><th>Aksi</th></tr>
            </thead>
            <tbody id="ops-ds-tbody">
              ${state.driverSchedules.length ? state.driverSchedules.map(s => {
                const acts = normalizeScheduleActivities(s);
                const actsHtml = acts.map(a => `
                  <div class="drv-act-pill-line">
                    <code>${esc(a.start_time)} – ${a.is_until_home ? 'Pulang' : esc(a.end_time)}</code>
                    <span>${esc(a.activity || '-')}</span>
                  </div>
                `).join('');
                return `
                  <tr>
                    <td data-sort-value="${esc(s.work_date || '')}"><b>${esc(s.work_date)}</b></td>
                    <td><b>${esc(s.driver_name)}</b><br><small><code>${esc(s.employee_no)}</code></small></td>
                    <td><span class="pill">${esc(String(s.section || 'Support').toUpperCase())}</span></td>
                    <td>${actsHtml}</td>
                    <td>
                      <div class="ops-actions">
                        <button type="button" class="btn btn-sm btn-secondary ops-ds-add-dept" data-date="${esc(s.work_date)}" data-nik="${esc(s.employee_no)}">+ Dept Lain</button>
                        <button type="button" class="btn btn-sm btn-secondary ops-ds-del" data-id="${esc(s.id)}">Hapus</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="5" class="empty">Belum ada jadwal driver tersimpan.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const buildTime24Html = (prefix, label, val = '') => {
    const parts = String(val || '').match(/^(\d{1,2}):(\d{2})$/);
    const hh = parts ? parts[1].padStart(2, '0') : '';
    const mm = parts ? parts[2].padStart(2, '0') : '';
    return `
      <div class="ops-time24-group" role="group" aria-label="${esc(label)} (24 Jam)">
        <input type="text" inputmode="numeric" maxlength="2" class="input ops-time24-hh ${prefix}-hh" value="${esc(hh)}" placeholder="JJ" aria-label="${esc(label)} Jam (00-23)">
        <span class="ops-time24-sep">:</span>
        <input type="text" inputmode="numeric" maxlength="2" class="input ops-time24-mm ${prefix}-mm" value="${esc(mm)}" placeholder="MM" aria-label="${esc(label)} Menit (00-59)">
      </div>
    `;
  };

  const readTime24Value = (rowEl, prefix) => {
    const hhRaw = String(rowEl?.querySelector(`.${prefix}-hh`)?.value || '').replace(/\D/g, '');
    const mmRaw = String(rowEl?.querySelector(`.${prefix}-mm`)?.value || '').replace(/\D/g, '');
    if (!hhRaw && !mmRaw) return '';
    if (!hhRaw) return '';
    const hhNum = Math.min(23, Math.max(0, Number(hhRaw)));
    const mmNum = mmRaw === '' ? 0 : Math.min(59, Math.max(0, Number(mmRaw)));
    return `${String(hhNum).padStart(2, '0')}:${String(mmNum).padStart(2, '0')}`;
  };

  const openDriverScheduleModal = ({ preDate = getLocalTodayIso(), preDriver = '', preSection = '' } = {}) => {
    document.getElementById('ops-ds-modal')?.remove();
    const chosenDriver = preDriver || driverList[0]?.employee_no || '';
    const chosenSection = preSection || drvCfg.sections[0] || 'Support';

    const buildActivityRowHtml = idx => `
      <div class="drv-act-row drv-act-modal-row">
        <label class="ops-field drv-act-desc-wrap"><span>Kegiatan #${idx + 1}</span><input type="text" class="input drv-act-desc" placeholder="Contoh: Mengantar Direksi"></label>
        <div class="ops-field"><span>Jam Mulai (24J)</span>${buildTime24Html('drv-act-start', `Jam Mulai Kegiatan ${idx + 1}`)}</div>
        <div class="ops-field"><span>Jam Selesai (24J)</span>${buildTime24Html('drv-act-end', `Jam Selesai Kegiatan ${idx + 1}`)}</div>
        <label class="ops-check drv-act-home-wrap"><input type="checkbox" class="drv-act-home"> <span>s/d Selesai / Pulang</span></label>
        <button type="button" class="btn btn-sm btn-secondary drv-act-del" title="Hapus kegiatan">Hapus</button>
      </div>
    `;

    const modal = document.createElement('div');
    modal.id = 'ops-ds-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-ds-modal-title">
        <div class="employee-modal-head">
          <div>
            <small>DRIVERS · SCHEDULE INPUT (24 JAM)</small>
            <h2 id="ops-ds-modal-title">Tambah Jadwal Driver</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-ds-modal-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid">
          <label class="ops-field"><span>Tanggal</span><input id="ops-ds-date" type="date" class="input" value="${esc(preDate)}"></label>
          <label class="ops-field"><span>Driver</span>
            <select id="ops-ds-driver" class="input">
              ${driverList.map(d => `<option value="${esc(d.employee_no)}" ${d.employee_no === chosenDriver ? 'selected' : ''}>${esc(d.full_name)} (${esc(d.employee_no)})</option>`).join('')}
            </select>
          </label>
          <label class="ops-field"><span>Departemen</span>
            <select id="ops-ds-section" class="input">
              ${drvCfg.sections.map(sec => `<option value="${esc(sec)}" ${sec === chosenSection ? 'selected' : ''}>${esc(sec.toUpperCase())}</option>`).join('')}
            </select>
          </label>
          <label class="ops-field"><span>No. Polisi / Catatan (Opsional)</span><input id="ops-ds-nopol" type="text" class="input" placeholder="Opsional"></label>
        </div>

        <div class="drv-activities-box">
          <div class="drv-activities-head">
            <b>Kegiatan &amp; Estimasi Jam — Format 24 Jam JJ:MM (5 baris awal)</b>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-ds-add-act">+ Tambah Kegiatan</button>
          </div>
          <div id="ops-ds-act-list" class="drv-act-list ops-modal-scroll">
            ${[0, 1, 2, 3, 4].map(i => buildActivityRowHtml(i)).join('')}
          </div>
        </div>

        <div id="ops-ds-modal-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-ds-modal-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-ds-add">Simpan Jadwal</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => {
      if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => {
      if (e.target === modal) closeModal();
    });
    modal.querySelector('#ops-ds-modal-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-ds-modal-cancel')?.addEventListener('click', closeModal);

    const actList = modal.querySelector('#ops-ds-act-list');
    const errBox = modal.querySelector('#ops-ds-modal-err');

    // Delegated ultra-lightweight listeners for all activity rows (2-part 24h inputs + checkbox + delete)
    actList?.addEventListener('input', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      const digits = inp.value.replace(/\D/g, '').slice(0, 2);
      inp.value = digits;
      if (digits.length === 2) {
        const isHour = inp.classList.contains('ops-time24-hh');
        const maxVal = isHour ? 23 : 59;
        const clamped = Math.min(maxVal, Math.max(0, Number(digits)));
        inp.value = String(clamped).padStart(2, '0');
        if (isHour) {
          const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
          if (mmInp && !mmInp.disabled) {
            mmInp.focus();
            mmInp.select();
          }
        }
      }
    });

    actList?.addEventListener('keydown', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const isHour = inp.classList.contains('ops-time24-hh');
        const mod = isHour ? 24 : 60;
        const cur = inp.value === '' ? (e.key === 'ArrowUp' ? 0 : mod - 1) : Number(inp.value);
        const next = (cur + (e.key === 'ArrowUp' ? 1 : -1) + mod) % mod;
        inp.value = String(next).padStart(2, '0');
      } else if (e.key === ':' && inp.classList.contains('ops-time24-hh')) {
        e.preventDefault();
        if (inp.value) inp.value = String(Math.min(23, Math.max(0, Number(inp.value)))).padStart(2, '0');
        const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
        if (mmInp && !mmInp.disabled) {
          mmInp.focus();
          mmInp.select();
        }
      }
    });

    actList?.addEventListener('focusout', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      const digits = inp.value.replace(/\D/g, '');
      const isHour = inp.classList.contains('ops-time24-hh');
      if (digits !== '') {
        const clamped = Math.min(isHour ? 23 : 59, Math.max(0, Number(digits)));
        inp.value = String(clamped).padStart(2, '0');
      }
      if (isHour && digits !== '') {
        const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
        if (mmInp && mmInp.value === '' && !mmInp.disabled) {
          mmInp.value = '00';
        }
      }
    });

    actList?.addEventListener('change', e => {
      const chk = e.target.closest('.drv-act-home');
      if (!chk) return;
      const rowEl = chk.closest('.drv-act-row');
      const endHh = rowEl?.querySelector('.drv-act-end-hh');
      const endMm = rowEl?.querySelector('.drv-act-end-mm');
      [endHh, endMm].forEach(el => {
        if (!el) return;
        el.disabled = chk.checked;
        if (chk.checked) el.value = '';
      });
    });

    actList?.addEventListener('click', e => {
      const delBtn = e.target.closest('.drv-act-del');
      if (!delBtn) return;
      const rowEl = delBtn.closest('.drv-act-row');
      if (!rowEl) return;
      if (actList.querySelectorAll('.drv-act-row').length > 1) {
        rowEl.remove();
      } else {
        rowEl.querySelector('.drv-act-desc').value = '';
        rowEl.querySelectorAll('.ops-time24-hh, .ops-time24-mm').forEach(el => {
          el.value = '';
          el.disabled = false;
        });
        const chk = rowEl.querySelector('.drv-act-home');
        if (chk) chk.checked = false;
      }
    });

    modal.querySelector('#ops-ds-add-act')?.addEventListener('click', () => {
      const nextIdx = actList.querySelectorAll('.drv-act-row').length;
      const tmp = document.createElement('div');
      tmp.innerHTML = buildActivityRowHtml(nextIdx);
      const row = tmp.firstElementChild;
      if (row) actList.appendChild(row);
    });

    modal.querySelector('#ops-ds-add')?.addEventListener('click', async () => {
      errBox.textContent = '';
      const work_date = modal.querySelector('#ops-ds-date')?.value;
      const employee_no = modal.querySelector('#ops-ds-driver')?.value;
      const section = modal.querySelector('#ops-ds-section')?.value || 'Support';
      const notes = modal.querySelector('#ops-ds-nopol')?.value?.trim() || '';
      if (!work_date || !employee_no) {
        errBox.textContent = 'Tanggal dan Driver wajib diisi.';
        return;
      }

      const rawRows = [...actList.querySelectorAll('.drv-act-row')].map((r, idx) => ({
        idx: idx + 1,
        activity: r.querySelector('.drv-act-desc')?.value?.trim() || '',
        start_time: readTime24Value(r, 'drv-act-start'),
        is_until_home: Boolean(r.querySelector('.drv-act-home')?.checked),
        end_time: readTime24Value(r, 'drv-act-end')
      })).filter(r => r.activity || r.start_time || r.end_time || r.is_until_home);

      if (!rawRows.length) {
        errBox.textContent = 'Isi minimal 1 baris kegiatan dan jam mulai.';
        return;
      }
      for (const r of rawRows) {
        if (!r.start_time) {
          errBox.textContent = `Kegiatan #${r.idx}: Jam Mulai (JJ:MM) wajib diisi.`;
          return;
        }
        if (!r.is_until_home && !r.end_time) {
          errBox.textContent = `Kegiatan #${r.idx}: isi Jam Selesai (JJ:MM) atau centang "s/d Selesai / Pulang".`;
          return;
        }
      }

      const activities = rawRows.map(r => ({
        start_time: r.start_time,
        end_time: r.is_until_home ? '' : r.end_time,
        is_until_home: r.is_until_home,
        activity: r.activity
      }));

      const emp = driverList.find(d => d.employee_no === employee_no);
      const firstStart = activities[0].start_time;
      const lastAct = activities[activities.length - 1];
      const lastEnd = lastAct.is_until_home ? '' : lastAct.end_time;

      const newRow = {
        id: `ds-${Date.now()}`,
        work_date,
        employee_no,
        driver_name: emp?.full_name || employee_no,
        section,
        start_time: firstStart,
        end_time: lastEnd,
        activities,
        destination: activities.map(a => a.activity).filter(Boolean).join(' + '),
        vehicle_no: '',
        notes
      };

      const nextCheck = validateDriverSchedules([...state.driverSchedules, newRow], allEmployees, state.settings);
      if (!nextCheck.valid) {
        errBox.textContent = nextCheck.conflicts[0]?.message || 'Jadwal bentrok pada jam yang sama.';
        return;
      }

      if (ctx.isDemoMode) {
        state.driverSchedules = [newRow, ...state.driverSchedules];
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('driver_daily_schedules').insert(newRow);
        if (error) {
          errBox.textContent = `Gagal menyimpan jadwal driver: ${formatAppError(error)}`;
          return;
        }
        invalidateOpsStateCache();
      }
      closeModal();
      await renderDriverScheduleView(host, ctx);
      showInlineBanner(host, `Jadwal ${newRow.driver_name} (${newRow.section}, ${newRow.work_date}) berhasil disimpan.`, 'ok');
    });
  };

  host.querySelector('#ops-ds-open-modal')?.addEventListener('click', () => {
    openDriverScheduleModal({});
  });

  host.querySelector('#ops-ds-tbody')?.addEventListener('click', async event => {
    const addDeptBtn = event.target.closest('.ops-ds-add-dept');
    if (addDeptBtn) {
      openDriverScheduleModal({
        preDate: addDeptBtn.dataset.date || getLocalTodayIso(),
        preDriver: addDeptBtn.dataset.nik || '',
        preSection: 'Radin'
      });
      return;
    }
    const delBtn = event.target.closest('.ops-ds-del');
    if (delBtn) {
      const id = delBtn.dataset.id;
      if (ctx.isDemoMode) {
        state.driverSchedules = state.driverSchedules.filter(s => s.id !== id);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('driver_daily_schedules').delete().eq('id', id);
        if (error) {
          showInlineBanner(host, `Gagal menghapus jadwal driver: ${formatAppError(error)}`, 'error');
          return;
        }
        invalidateOpsStateCache();
      }
      await renderDriverScheduleView(host, ctx);
      showInlineBanner(host, 'Jadwal driver dihapus.', 'ok');
    }
  });
}

export async function renderDriverManagementView(host, ctx) {
  const state = await loadOpsState(ctx);
  const allEmployees = getAllKnownEmployees(ctx);
  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const monthKey = host.dataset.drvRecMonth || getLocalCurrentMonthKey();
  const halfPeriod = host.dataset.drvRecHalf || getCurrentDriverHalfPeriod();
  const editingKey = host.dataset.drvEditKey || '';

  const rec = reconcileDriverSchedulesAndAttendance({
    monthKey,
    halfPeriod,
    drivers: eligibleDrivers,
    schedules: state.driverSchedules,
    rawEvents: state.rawEvents,
    reconciliations: state.driverReconciliations || [],
    calendarDays: state.calendarDays,
    settings: state.settings
  });

  const calMap = new Map((state.calendarDays || []).map(c => [c.cal_date, c]));
  const editingRow = editingKey ? rec.rows.find(r => r.key === editingKey) : null;

  const addOneDay = isoDate => {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString().slice(0, 10);
  };

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Cocokan Dengan Absensi &amp; Penanganan Case Abnormal Driver</h2>
          </div>
          <div class="ops-actions">
            <input type="month" id="ops-drv-rec-month" class="input" value="${esc(monthKey)}" aria-label="Pilih bulan rekonsiliasi driver">
            <select id="ops-drv-rec-half" class="input" aria-label="Pilih periode rekonsiliasi">
              <option value="P1" ${halfPeriod === 'P1' ? 'selected' : ''}>Periode 1 – 15</option>
              <option value="P2" ${halfPeriod === 'P2' ? 'selected' : ''}>Periode 16 – Akhir Bulan</option>
              <option value="FULL" ${halfPeriod === 'FULL' ? 'selected' : ''}>1 – Akhir Bulan (Penuh)</option>
            </select>
          </div>
        </div>
      </div>

      ${rec.anomalies.length ? `
        <div class="card ops-card drv-anomaly-card" role="alert">
          <div class="ops-head" style="margin-bottom:8px">
            <div>
              <h3 class="text-danger">Data Janggal Terdeteksi (${rec.anomalies.length}) — Segera Cek Sebelum Cetak Report</h3>
            </div>
          </div>
          <div class="drv-anomaly-list">
            ${rec.anomalies.map(a => `
              <div class="drv-anomaly-item">
                <div>
                  <span class="pill danger">${esc(a.anomalyType)}</span>
                  <b>${esc(a.driver_name)}</b> (${esc(a.work_date)}) · Tap: <code>${esc(a.punchIn || '-')}</code> s/d <code>${esc(a.punchOut || 'KOSONG')}</code>
                  <div class="ops-sub">${esc(a.anomalyMessage)}</div>
                </div>
                <button type="button" class="btn btn-sm btn-primary ops-drv-open-abnormal" data-key="${esc(a.key)}">Atur Case Abnormal</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : `
        <div class="ops-flash-banner ops-flash-ok">Semua data jadwal dan absensi driver pada periode <b>${esc(rec.window.headerLabel)}</b> telah bersih / terkonfirmasi tanpa anomali.</div>
      `}

      ${editingRow ? `
        <div class="card ops-card drv-abnormal-editor">
          <div class="ops-head">
            <div>
              <h3>Kalkulator &amp; Koreksi Case Abnormal — ${esc(editingRow.driver_name)} (${esc(editingRow.work_date)})</h3>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-abn-cancel">Tutup Editor</button>
          </div>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Jam Masuk Aktual</span><input id="ops-abn-in" type="time" class="input" value="${esc(editingRow.effectiveIn || '06:30')}"></label>
            <label class="ops-field"><span>Tanggal Pulang Aktual</span><input id="ops-abn-out-date" type="date" class="input" value="${esc(editingRow.checkoutDate || editingRow.work_date)}"></label>
            <label class="ops-field"><span>Jam Pulang Aktual</span><input id="ops-abn-out" type="time" class="input" value="${esc(editingRow.effectiveOut || '02:00')}"></label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-secondary" id="ops-abn-nextday" data-next="${esc(addOneDay(editingRow.work_date))}">Set Pulang Lewat Hari (+1)</button>
            </div>
            <label class="ops-field" style="grid-column:span 2"><span>Catatan / Alasan Case Abnormal</span><input id="ops-abn-note" type="text" class="input" value="${esc(editingRow.reconciliation?.notes || 'Lembur pengantaran luar kota lewat hari')}"></label>
          </div>
          <div id="ops-abn-preview" class="drv-abn-preview-box"></div>
          <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="btn btn-primary" id="ops-abn-save">Simpan &amp; Selesaikan Case Abnormal</button>
          </div>
        </div>
      ` : ''}

      <div class="card ops-card">
        <h3>Hasil Pencocokan Harian (${esc(rec.window.headerLabel)})</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Driver</th>
                <th>Jadwal Manual (Dept)</th>
                <th>Tap Absensi</th>
                <th>Jam Hitungan</th>
                <th class="num">Hadir</th>
                <th class="num">Lembur</th>
                <th class="num">Estimasi Upah</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${rec.rows.length ? rec.rows.map(r => {
                const deptSummary = r.schedules.map(s => `${s.section} (${s.start_time || '-'}-${s.end_time || 'Pulang'})`).join(' + ') || '-';
                return `
                  <tr>
                    <td data-sort-value="${esc(r.work_date || '')}"><b>${esc(r.work_date)}</b><br><small>${esc(r.metrics.dayRule.dayLabel)}</small></td>
                    <td><b>${esc(r.driver_name)}</b><br><small><code>${esc(r.employee_no)}</code></small></td>
                    <td><small>${esc(deptSummary)}</small></td>
                    <td><code>${esc(r.punchIn || '-')}</code> – <code>${esc(r.punchOut || '-')}</code></td>
                    <td>
                      <b>${esc(r.effectiveIn || '-')} – ${esc(r.effectiveOut || '-')}</b>
                      ${r.isOvernight ? `<span class="pill gold">Lewat Hari (${esc(r.checkoutDate)})</span>` : ''}
                    </td>
                    <td class="num">${r.metrics.presentDays} hr<br><small>(${r.metrics.normalHours}j)</small></td>
                    <td class="num"><b>${r.metrics.overtimeHours} j</b>${r.metrics.breakDeductionHours ? `<br><small>pot. ${r.metrics.breakDeductionHours}j</small>` : ''}</td>
                    <td class="num"><b>${fmtIdr(r.metrics.normalPay + r.metrics.overtimePay)}</b></td>
                    <td>
                      ${r.anomalyType
                        ? `<span class="pill danger">${esc(r.anomalyType)}</span>`
                        : (r.isResolved ? '<span class="pill green">Abnormal Resolved</span>' : '<span class="pill green">Cocok</span>')}
                    </td>
                    <td><button type="button" class="btn btn-sm btn-secondary ops-drv-open-abnormal" data-key="${esc(r.key)}">${r.anomalyType ? 'Perbaiki' : 'Adjust'}</button></td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="10" class="empty">Belum ada jadwal maupun data absensi driver pada periode ini.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  host.querySelector('#ops-drv-rec-month')?.addEventListener('change', e => {
    host.dataset.drvRecMonth = e.target.value || getLocalCurrentMonthKey();
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });
  host.querySelector('#ops-drv-rec-half')?.addEventListener('change', e => {
    host.dataset.drvRecHalf = e.target.value || getCurrentDriverHalfPeriod();
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });
  host.querySelectorAll('.ops-drv-open-abnormal').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.drvEditKey = btn.dataset.key;
      renderDriverManagementView(host, ctx);
    });
  });
  host.querySelector('#ops-abn-cancel')?.addEventListener('click', () => {
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });

  if (editingRow) {
    const inEl = host.querySelector('#ops-abn-in');
    const outDateEl = host.querySelector('#ops-abn-out-date');
    const outEl = host.querySelector('#ops-abn-out');
    const noteEl = host.querySelector('#ops-abn-note');
    const prevEl = host.querySelector('#ops-abn-preview');

    const updateAbnPreview = () => {
      const m = computeDriverDayMetrics({
        workDate: editingRow.work_date,
        startTime: inEl.value,
        endTime: outEl.value,
        checkoutDate: outDateEl.value,
        isOvernight: outDateEl.value > editingRow.work_date,
        calendarMap: calMap,
        settings: state.settings
      });
      prevEl.innerHTML = `
        <b>Simulasi Hitungan Otomatis:</b> Total Durasi <b>${(m.totalMinutes / 60).toFixed(2)} jam</b> &rarr;
        Hadir <b>${m.presentDays} hari (${m.normalHours}j)</b> = <b>${fmtIdr(m.normalPay)}</b> ·
        Lembur Bersih <b>${m.overtimeHours} jam</b>${m.breakDeductionHours ? ` (dikurangi istirahat ${m.breakDeductionHours}j)` : ''} = <b>${fmtIdr(m.overtimePay)}</b> ·
        Total = <b>${fmtIdr(m.normalPay + m.overtimePay)}</b>
      `;
    };

    updateAbnPreview();
    [inEl, outDateEl, outEl].forEach(el => el?.addEventListener('input', updateAbnPreview));

    host.querySelector('#ops-abn-nextday')?.addEventListener('click', btnEv => {
      outDateEl.value = btnEv.currentTarget.dataset.next;
      updateAbnPreview();
    });

    host.querySelector('#ops-abn-save')?.addEventListener('click', async () => {
      const row = {
        id: `drec-${compactNik(editingRow.employee_no)}-${editingRow.work_date}`,
        employee_no: editingRow.employee_no,
        driver_name: editingRow.driver_name,
        work_date: editingRow.work_date,
        checkout_date: outDateEl.value || editingRow.work_date,
        actual_check_in: inEl.value,
        actual_check_out: outEl.value,
        is_overnight: (outDateEl.value || editingRow.work_date) > editingRow.work_date,
        resolved: true,
        notes: noteEl.value?.trim() || 'Resolved HR',
        updated_at: new Date().toISOString()
      };

      const nextList = [...(state.driverReconciliations || [])];
      const idx = nextList.findIndex(x => compactNik(x.employee_no) === compactNik(row.employee_no) && x.work_date === row.work_date);
      if (idx >= 0) nextList[idx] = row;
      else nextList.push(row);
      state.driverReconciliations = nextList;

      if (ctx.isDemoMode) {
        saveDemoOpsState(state);
      } else {
        try {
          const { error } = await ctx.supabase.from('driver_attendance_reconciliations').upsert(row, { onConflict: 'employee_no,work_date' });
          if (error) throw error;
          invalidateOpsStateCache();
        } catch (err) {
          showInlineBanner(host, `Gagal menyimpan koreksi abnormal: ${formatAppError(err)}`, 'error');
          return;
        }
      }
      delete host.dataset.drvEditKey;
      await renderDriverManagementView(host, ctx);
      showInlineBanner(host, `Case abnormal ${row.driver_name} (${row.work_date}) berhasil diselesaikan dan siap masuk ke Report.`, 'ok');
    });
  }
}

export async function renderDriverReportsView(host, ctx) {
  return renderDriverReportsModule(host, ctx, {
    loadOpsState,
    saveDemoOpsState,
    invalidateOpsStateCache,
    getAllKnownEmployees,
    showInlineBanner,
    exportSheetXlsx,
    OPS_SETTINGS_KEY,
    DRIVER_ADJUSTMENTS_KEY
  });
}

// ============================================================================
// 6. STATIONERY & ATK (BATCH INPUT, REPORT ATK 4-IN-1, PURCHASE PLAN SUGGESTION, MATERIAL MANAGEMENT)
// ============================================================================
export async function renderStationeryInputView(host, ctx) {
  const state = await loadOpsState(ctx);
  const departments = state.stationeryDepartments?.length
    ? state.stationeryDepartments
    : normalizeStationeryDepartments(SEED_STATIONERY_DEPARTMENTS, state.settings.stationery.canonicalSlocs);
  const items = normalizeStationeryItems(state.stationeryItems || []);
  const itemById = new Map(items.map(it => [it.id, it]));
  const todayIso = getLocalTodayIso();
  const isRootAdmin = Boolean(ctx?.profile?.isRootAdmin || isRootAdminAccount(ctx?.profile || {}));
  let mvSearchQuery = host.dataset.atkMvSearch || '';

  document.getElementById('ops-atk-modal')?.remove();
  document.getElementById('ops-atk-edit-modal')?.remove();

  const renderMovementRowsHtml = list => {
    const colSpan = isRootAdmin ? 8 : 7;
    if (!list.length) {
      return `<tr><td colspan="${colSpan}" class="empty">${mvSearchQuery.trim() ? 'Tidak ada transaksi yang cocok dengan pencarian.' : 'Belum ada transaksi stok.'}</td></tr>`;
    }
    return list.slice(0, 150).map(mv => {
      const txType = String(mv.tx_type || '').toUpperCase();
      const isIn = txType === 'IN';
      const isAdj = txType === 'ADJUSTMENT';
      const typeLabel = isIn ? 'Barang Masuk' : (isAdj ? 'Penyesuaian' : 'Barang Keluar');
      const pillTone = isIn ? 'green' : (isAdj ? 'blue' : 'gold');
      const deptLabel = resolveCanonicalSloc(mv.sloc_canonical || mv.sloc_raw || 'HR GA', state.settings);
      return `
        <tr data-mv-id="${esc(mv.id)}">
          <td class="nowrap" data-sort-value="${esc(mv.tx_date || '')}">${esc(mv.tx_date)}</td>
          <td class="nowrap"><span class="pill ${pillTone}">${esc(typeLabel)}</span></td>
          <td class="nowrap">${esc(deptLabel)}</td>
          <td><b>${esc(mv.item_name)}</b></td>
          <td class="num nowrap"><b>${isAdj ? Number(mv.qty || 0) : Math.abs(Number(mv.qty || 0))}</b></td>
          <td class="nowrap">${esc(mv.unit)}</td>
          <td>${esc(mv.notes || '-')}</td>
          ${isRootAdmin ? `<td class="nowrap"><button type="button" class="btn btn-sm btn-secondary ops-atk-mv-edit" data-mv-id="${esc(mv.id)}">Edit</button></td>` : ''}
        </tr>
      `;
    }).join('');
  };

  const filteredMovements = filterStationeryMovements(state.stationeryMovements, mvSearchQuery, state.settings);

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Riwayat Stock Movement (<span id="ops-atk-mv-count">${filteredMovements.length}</span>)</h2>
          </div>
          <div class="ops-actions">
            <input id="ops-atk-mv-search" type="search" class="input" value="${esc(mvSearchQuery)}" placeholder="Cari tanggal, type, departemen, item, qty, keterangan..." aria-label="Cari stock movement">
            <button type="button" class="btn btn-primary" id="ops-atk-open-modal">+ Tambah Transaksi</button>
          </div>
        </div>
        <div class="table-wrap" style="margin-top:12px">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Type</th>
                <th>Departemen</th>
                <th>Item</th>
                <th class="num">Qty</th>
                <th>Satuan</th>
                <th>Keterangan</th>
                ${isRootAdmin ? '<th>Aksi</th>' : ''}
              </tr>
            </thead>
            <tbody id="ops-atk-mv-tbody">
              ${renderMovementRowsHtml(filteredMovements)}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const mvTbody = host.querySelector('#ops-atk-mv-tbody');
  const mvCountEl = host.querySelector('#ops-atk-mv-count');
  host.querySelector('#ops-atk-mv-search')?.addEventListener('input', e => {
    mvSearchQuery = e.target.value || '';
    host.dataset.atkMvSearch = mvSearchQuery;
    const nextFiltered = filterStationeryMovements(state.stationeryMovements, mvSearchQuery, state.settings);
    if (mvTbody) mvTbody.innerHTML = renderMovementRowsHtml(nextFiltered);
    if (mvCountEl) mvCountEl.textContent = String(nextFiltered.length);
  });

  const openEditMovementModal = mv => {
    if (!isRootAdmin || !mv) return;
    document.getElementById('ops-atk-edit-modal')?.remove();
    const sortedItems = [...items].sort((a, b) => String(a.item_name || '').localeCompare(String(b.item_name || '')));
    const currentDept = resolveCanonicalSloc(mv.sloc_canonical || mv.sloc_raw || 'HR GA', state.settings);
    const currentTxType = String(mv.tx_type || 'OUT').toUpperCase();
    const modal = document.createElement('div');
    modal.id = 'ops-atk-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" style="width:min(560px,100%)" role="dialog" aria-modal="true" aria-labelledby="ops-atk-edit-title">
        <div class="employee-modal-head">
          <div>
            <small>ROOT ADMIN · EDIT STOCK MOVEMENT</small>
            <h2 id="ops-atk-edit-title">Edit Transaksi Stock Movement</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-edit-close" aria-label="Tutup">×</button>
        </div>
        <form id="ops-atk-edit-form">
          <div class="ops-form-grid">
            <label class="ops-field"><span>Tanggal</span>
              <input id="ops-mv-edit-date" type="date" class="input" value="${esc(String(mv.tx_date || todayIso).slice(0, 10))}" required>
            </label>
            <label class="ops-field"><span>Type</span>
              <select id="ops-mv-edit-type" class="input" required>
                <option value="OUT" ${currentTxType === 'OUT' ? 'selected' : ''}>Barang Keluar</option>
                <option value="IN" ${currentTxType === 'IN' ? 'selected' : ''}>Barang Masuk</option>
              </select>
            </label>
            <label class="ops-field"><span>Departemen</span>
              <select id="ops-mv-edit-dept" class="input" required>
                ${departments.map(d => `<option value="${esc(d.name)}" ${currentDept === d.name ? 'selected' : ''}>${esc(d.dept_code)} — ${esc(d.name)}</option>`).join('')}
                ${!departments.some(d => d.name === currentDept) ? `<option value="${esc(currentDept)}" selected>${esc(currentDept)}</option>` : ''}
              </select>
            </label>
            <label class="ops-field"><span>Qty</span>
              <input id="ops-mv-edit-qty" type="number" min="1" step="1" class="input" value="${Math.abs(Number(mv.qty || 0))}" required>
            </label>
            <label class="ops-field" style="grid-column:1 / -1"><span>Item ATK</span>
              <select id="ops-mv-edit-item" class="input" required>
                ${sortedItems.map(it => `<option value="${esc(it.id)}" ${String(mv.item_id) === String(it.id) ? 'selected' : ''}>${esc(it.item_code)} — ${esc(it.item_name)} (Stok: ${it.current_stock} ${esc(it.unit)})</option>`).join('')}
              </select>
            </label>
            <label class="ops-field" style="grid-column:1 / -1"><span>Keterangan</span>
              <input id="ops-mv-edit-notes" type="text" class="input" value="${esc(mv.notes || '')}" placeholder="Keterangan opsional">
            </label>
          </div>
          <div id="ops-atk-edit-err" class="form-error" role="alert" style="margin-top:10px"></div>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
            <button type="button" class="btn btn-secondary" id="ops-atk-edit-cancel">Batal</button>
            <button type="submit" class="btn btn-primary" id="ops-atk-edit-save">Simpan Perubahan</button>
          </div>
        </form>
      </section>
    `;
    document.body.appendChild(modal);

    const closeEdit = () => {
      document.removeEventListener('keydown', onEscEdit);
      modal.remove();
    };
    const onEscEdit = e => {
      if (e.key === 'Escape') closeEdit();
    };
    document.addEventListener('keydown', onEscEdit);
    modal.querySelector('#ops-atk-edit-close')?.addEventListener('click', closeEdit);
    modal.querySelector('#ops-atk-edit-cancel')?.addEventListener('click', closeEdit);

    modal.querySelector('#ops-atk-edit-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = modal.querySelector('#ops-atk-edit-err');
      const saveBtn = modal.querySelector('#ops-atk-edit-save');
      if (errEl) errEl.textContent = '';

      const patch = {
        tx_date: modal.querySelector('#ops-mv-edit-date')?.value || '',
        tx_type: modal.querySelector('#ops-mv-edit-type')?.value || 'OUT',
        department: modal.querySelector('#ops-mv-edit-dept')?.value || 'HR GA',
        item_id: modal.querySelector('#ops-mv-edit-item')?.value || '',
        qty: Number(modal.querySelector('#ops-mv-edit-qty')?.value || 0),
        notes: modal.querySelector('#ops-mv-edit-notes')?.value?.trim() || ''
      };

      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Menyimpan…';
      }
      try {
        const updated = updateStationeryMovementRecord({
          items: state.stationeryItems,
          ledger: state.stationeryMovements,
          movementId: mv.id,
          patch,
          settings: state.settings
        });

        if (ctx.isDemoMode || !ctx.supabase) {
          state.stationeryItems = updated.items;
          state.stationeryMovements = updated.ledger;
          saveDemoOpsState(state);
        } else {
          const entry = updated.updatedEntry;
          const { error: mvErr } = await ctx.supabase
            .from('stationery_movements')
            .update({
              tx_date: entry.tx_date,
              tx_type: entry.tx_type,
              item_id: entry.item_id,
              item_code: entry.item_code,
              item_name: entry.item_name,
              qty: entry.qty,
              unit: entry.unit,
              sloc_raw: entry.sloc_raw,
              sloc_canonical: entry.sloc_canonical,
              balance_before: entry.balance_before,
              balance_after: entry.balance_after,
              notes: entry.notes
            })
            .eq('id', entry.id);
          if (mvErr) throw mvErr;

          for (const itemUpd of updated.itemUpdates) {
            const { error: itErr } = await ctx.supabase
              .from('stationery_items')
              .update({
                current_stock: itemUpd.current_stock,
                updated_at: new Date().toISOString()
              })
              .eq('id', itemUpd.id);
            if (itErr) throw itErr;
          }
          invalidateOpsStateCache();
        }
        closeEdit();
        await renderStationeryInputView(host, ctx);
        showInlineBanner(host, `Transaksi "${updated.updatedEntry.item_name}" berhasil diperbarui.`, 'ok');
      } catch (err) {
        if (errEl) errEl.textContent = formatAppError(err, 'Gagal memperbarui transaksi.');
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Simpan Perubahan';
        }
      }
    });
  };

  if (isRootAdmin) {
    mvTbody?.addEventListener('click', e => {
      const editBtn = e.target.closest('.ops-atk-mv-edit');
      if (!editBtn) return;
      const targetMv = state.stationeryMovements.find(m => String(m.id) === String(editBtn.dataset.mvId));
      if (targetMv) openEditMovementModal(targetMv);
    });
  }

  const openTransactionModal = () => {
    document.getElementById('ops-atk-modal')?.remove();
    const indexedItems = items.map(it => ({
      it,
      codeLc: String(it.item_code || '').toLowerCase(),
      nameLc: String(it.item_name || '').toLowerCase(),
      label: `${it.item_code} — ${it.item_name}`
    }));

    const buildBlankBatchRowHtml = idx => `
      <tr class="atk-batch-row">
        <td class="num">${idx + 1}</td>
        <td>
          <div class="atk-combo-wrap">
            <input type="hidden" class="atk-batch-item" value="">
            <input type="text" class="input atk-batch-search" value="" placeholder="Ketik kode atau nama item..." autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-label="Cari item ATK baris ${idx + 1}">
          </div>
        </td>
        <td>
          <input type="number" min="1" step="1" class="input atk-batch-qty" value="" placeholder="0" aria-label="Qty baris ${idx + 1}">
        </td>
        <td class="atk-batch-unit-cell"><span class="pill atk-batch-unit">-</span></td>
        <td>
          <input type="text" class="input atk-batch-notes" placeholder="Keterangan opsional" aria-label="Keterangan baris ${idx + 1}">
        </td>
        <td>
          <button type="button" class="btn btn-sm btn-secondary atk-batch-del">Hapus</button>
        </td>
      </tr>
    `;

    const modal = document.createElement('div');
    modal.id = 'ops-atk-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-atk-modal-title">
        <div class="employee-modal-head">
          <div>
            <small>STATIONERY &amp; ATK · STOCK MOVEMENT</small>
            <h2 id="ops-atk-modal-title">Tambah Transaksi Stock Movement</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-modal-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid">
          <label class="ops-field"><span>Tanggal</span><input id="ops-atk-date" type="date" class="input" value="${esc(todayIso)}"></label>
          <label class="ops-field"><span>Type</span>
            <select id="ops-atk-type" class="input">
              <option value="OUT">Barang Keluar</option>
              <option value="IN">Barang Masuk</option>
            </select>
          </label>
          <label class="ops-field"><span>Departemen</span>
            <select id="ops-atk-dept" class="input">
              ${departments.map(d => `<option value="${esc(d.name)}">${esc(d.dept_code)} — ${esc(d.name)}</option>`).join('')}
            </select>
          </label>
        </div>

        <div class="drv-activities-head" style="margin-top:14px">
          <b>Daftar Item Transaksi</b>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-add-row">+ Tambah Baris</button>
        </div>

        <div class="table-wrap ops-modal-scroll" style="margin-top:8px">
          <table class="atk-batch-table">
            <thead>
              <tr>
                <th style="width:42px">No</th>
                <th style="min-width:290px">Item</th>
                <th style="width:100px">Qty</th>
                <th style="width:90px">Satuan</th>
                <th style="min-width:190px">Keterangan (Opsional)</th>
                <th style="width:80px">Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-atk-batch-body">
              ${Array.from({ length: 10 }, (_, idx) => buildBlankBatchRowHtml(idx)).join('')}
            </tbody>
          </table>
        </div>

        <div id="ops-atk-combo-menu" class="atk-combo-menu hidden" role="listbox" aria-label="Saran item ATK"></div>

        <div id="ops-atk-modal-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-atk-modal-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-atk-submit">Simpan Transaksi</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const batchBody = modal.querySelector('#ops-atk-batch-body');
    const errBox = modal.querySelector('#ops-atk-modal-err');
    const comboMenu = modal.querySelector('#ops-atk-combo-menu');
    let activeSearchInp = null;
    let currentMatches = [];
    let activeMatchIdx = 0;

    const closeComboMenu = () => {
      if (activeSearchInp) activeSearchInp.setAttribute('aria-expanded', 'false');
      activeSearchInp = null;
      currentMatches = [];
      activeMatchIdx = 0;
      if (comboMenu) {
        comboMenu.classList.add('hidden');
        comboMenu.innerHTML = '';
      }
    };

    const closeModal = () => {
      closeComboMenu();
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => {
      if (e.key === 'Escape') {
        if (comboMenu && !comboMenu.classList.contains('hidden')) {
          e.stopPropagation();
          closeComboMenu();
          return;
        }
        closeModal();
      }
    };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => {
      if (e.target === modal) closeModal();
      else if (!e.target.closest('.atk-combo-wrap') && !e.target.closest('#ops-atk-combo-menu')) {
        closeComboMenu();
      }
    });
    modal.querySelector('#ops-atk-modal-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-atk-modal-cancel')?.addEventListener('click', closeModal);

    const renumberRows = () => {
      batchBody?.querySelectorAll('.atk-batch-row').forEach((tr, i) => {
        const noCell = tr.firstElementChild;
        if (noCell) noCell.textContent = String(i + 1);
      });
    };

    const appendBlankRow = () => {
      const idx = batchBody?.querySelectorAll('.atk-batch-row').length || 0;
      const tmp = document.createElement('tbody');
      tmp.innerHTML = buildBlankBatchRowHtml(idx);
      const newRow = tmp.firstElementChild;
      if (newRow && batchBody) batchBody.appendChild(newRow);
      return newRow;
    };

    const findComboMatches = query => {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return indexedItems.slice(0, 14).map(x => x.it);
      const tokens = q.split(/\s+/).filter(Boolean);
      const scored = [];
      for (const entry of indexedItems) {
        const codeMatch = entry.codeLc.includes(q);
        const tokenMatch = tokens.every(t => entry.nameLc.includes(t) || entry.codeLc.includes(t));
        if (!codeMatch && !tokenMatch) continue;
        let rank = 2;
        if (entry.codeLc.startsWith(q) || entry.nameLc.startsWith(q)) rank = 0;
        else if (codeMatch || entry.nameLc.includes(q)) rank = 1;
        scored.push({ rank, it: entry.it });
      }
      scored.sort((a, b) => a.rank - b.rank || a.it.item_name.localeCompare(b.it.item_name));
      return scored.slice(0, 15).map(s => s.it);
    };

    const highlightComboOption = idx => {
      if (!comboMenu) return;
      activeMatchIdx = currentMatches.length
        ? Math.max(0, Math.min(currentMatches.length - 1, idx))
        : 0;
      comboMenu.querySelectorAll('.atk-combo-opt').forEach((el, i) => {
        const active = i === activeMatchIdx;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active) el.scrollIntoView({ block: 'nearest' });
      });
    };

    const positionComboMenu = inp => {
      if (!comboMenu || !inp) return;
      const rect = inp.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 14;
      const showAbove = spaceBelow < 190 && rect.top > 220;
      comboMenu.style.left = `${Math.max(10, rect.left)}px`;
      comboMenu.style.width = `${Math.min(460, Math.max(380, rect.width))}px`;
      if (showAbove) {
        comboMenu.style.top = 'auto';
        comboMenu.style.bottom = `${Math.max(10, window.innerHeight - rect.top + 4)}px`;
      } else {
        comboMenu.style.bottom = 'auto';
        comboMenu.style.top = `${Math.min(window.innerHeight - 160, rect.bottom + 4)}px`;
      }
    };

    const renderComboMenuFor = inp => {
      if (!comboMenu || !inp) return;
      activeSearchInp = inp;
      inp.setAttribute('aria-expanded', 'true');
      currentMatches = findComboMatches(inp.value);
      activeMatchIdx = 0;
      if (!currentMatches.length) {
        comboMenu.innerHTML = '<div class="atk-combo-empty">Item tidak ditemukan</div>';
      } else {
        comboMenu.innerHTML = currentMatches.map((it, idx) => `
          <button type="button" class="atk-combo-opt ${idx === 0 ? 'is-active' : ''}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}" data-idx="${idx}" data-id="${esc(it.id)}">
            <span class="atk-combo-opt-main"><code>${esc(it.item_code)}</code> <b>${esc(it.item_name)}</b></span>
            <span class="atk-combo-opt-stock">Stok: ${it.current_stock} ${esc(it.unit)}</span>
          </button>
        `).join('');
      }
      positionComboMenu(inp);
      comboMenu.classList.remove('hidden');
    };

    const commitItemSelection = (inp, itemObj, { moveToQty = true } = {}) => {
      if (!inp || !itemObj) return;
      const rowEl = inp.closest('.atk-batch-row');
      const hiddenInp = rowEl?.querySelector('.atk-batch-item');
      const unitBadge = rowEl?.querySelector('.atk-batch-unit');
      const qtyInp = rowEl?.querySelector('.atk-batch-qty');
      if (hiddenInp) hiddenInp.value = itemObj.id;
      inp.value = `${itemObj.item_code} — ${itemObj.item_name}`;
      inp.dataset.committedLabel = inp.value;
      if (unitBadge) unitBadge.textContent = itemObj.unit || '-';
      if (qtyInp && !qtyInp.value) qtyInp.value = '1';
      closeComboMenu();
      if (moveToQty && qtyInp) {
        qtyInp.focus();
        qtyInp.select();
      }
    };

    comboMenu?.addEventListener('mousedown', e => {
      const optBtn = e.target.closest('.atk-combo-opt');
      if (!optBtn || !activeSearchInp) return;
      e.preventDefault();
      const it = itemById.get(optBtn.dataset.id);
      if (it) commitItemSelection(activeSearchInp, it, { moveToQty: true });
    });

    // Single delegated event handling for all 10+ batch rows (zero per-row listeners)
    batchBody?.addEventListener('focusin', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (searchInp) renderComboMenuFor(searchInp);
    });

    batchBody?.addEventListener('input', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (!searchInp) return;
      const rowEl = searchInp.closest('.atk-batch-row');
      const hiddenInp = rowEl?.querySelector('.atk-batch-item');
      const unitBadge = rowEl?.querySelector('.atk-batch-unit');
      if (searchInp.value !== searchInp.dataset.committedLabel) {
        if (hiddenInp) hiddenInp.value = '';
        if (unitBadge) unitBadge.textContent = '-';
      }
      renderComboMenuFor(searchInp);
    });

    batchBody?.addEventListener('keydown', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (searchInp) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (comboMenu?.classList.contains('hidden')) renderComboMenuFor(searchInp);
          else highlightComboOption(activeMatchIdx + 1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          highlightComboOption(activeMatchIdx - 1);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = currentMatches[activeMatchIdx] || currentMatches[0];
          if (chosen) {
            commitItemSelection(searchInp, chosen, { moveToQty: true });
          } else {
            const qtyInp = searchInp.closest('.atk-batch-row')?.querySelector('.atk-batch-qty');
            qtyInp?.focus();
          }
          return;
        }
        if (e.key === 'Tab' && !e.shiftKey) {
          const hiddenInp = searchInp.closest('.atk-batch-row')?.querySelector('.atk-batch-item');
          if (!hiddenInp?.value && searchInp.value.trim() && currentMatches.length) {
            e.preventDefault();
            commitItemSelection(searchInp, currentMatches[activeMatchIdx] || currentMatches[0], { moveToQty: true });
          } else {
            closeComboMenu();
          }
          return;
        }
        if (e.key === 'Escape' && comboMenu && !comboMenu.classList.contains('hidden')) {
          e.preventDefault();
          e.stopPropagation();
          closeComboMenu();
        }
        return;
      }

      const qtyInp = e.target.closest('.atk-batch-qty');
      if (qtyInp && e.key === 'Enter') {
        e.preventDefault();
        const notesInp = qtyInp.closest('.atk-batch-row')?.querySelector('.atk-batch-notes');
        notesInp?.focus();
        notesInp?.select();
        return;
      }

      const notesInp = e.target.closest('.atk-batch-notes');
      if (notesInp && e.key === 'Enter') {
        e.preventDefault();
        const rowEl = notesInp.closest('.atk-batch-row');
        let nextRow = rowEl?.nextElementSibling;
        if (!nextRow) nextRow = appendBlankRow();
        const nextSearch = nextRow?.querySelector('.atk-batch-search');
        nextSearch?.focus();
      }
    });

    batchBody?.addEventListener('click', e => {
      const delBtn = e.target.closest('.atk-batch-del');
      if (!delBtn) return;
      const rowEl = delBtn.closest('.atk-batch-row');
      if (!rowEl) return;
      if (activeSearchInp && rowEl.contains(activeSearchInp)) closeComboMenu();
      if (batchBody.querySelectorAll('.atk-batch-row').length > 1) {
        rowEl.remove();
        renumberRows();
      } else {
        const hiddenInp = rowEl.querySelector('.atk-batch-item');
        const searchInp = rowEl.querySelector('.atk-batch-search');
        const qtyInp = rowEl.querySelector('.atk-batch-qty');
        const notesInp = rowEl.querySelector('.atk-batch-notes');
        const unitBadge = rowEl.querySelector('.atk-batch-unit');
        if (hiddenInp) hiddenInp.value = '';
        if (searchInp) { searchInp.value = ''; searchInp.dataset.committedLabel = ''; }
        if (qtyInp) qtyInp.value = '';
        if (notesInp) notesInp.value = '';
        if (unitBadge) unitBadge.textContent = '-';
      }
    });

    modal.querySelector('#ops-atk-add-row')?.addEventListener('click', () => {
      const added = appendBlankRow();
      added?.querySelector('.atk-batch-search')?.focus();
    });

    modal.querySelector('#ops-atk-submit')?.addEventListener('click', async () => {
      errBox.textContent = '';
      const txDate = modal.querySelector('#ops-atk-date')?.value || todayIso;
      const txType = modal.querySelector('#ops-atk-type')?.value || 'OUT';
      const department = modal.querySelector('#ops-atk-dept')?.value || 'HR GA';

      const selectedRows = [...(batchBody?.querySelectorAll('.atk-batch-row') || [])]
        .map((tr, i) => {
          let itemId = tr.querySelector('.atk-batch-item')?.value || '';
          const typedVal = tr.querySelector('.atk-batch-search')?.value?.trim() || '';
          if (!itemId && typedVal) {
            const direct = findComboMatches(typedVal);
            if (direct.length === 1) itemId = direct[0].id;
          }
          return {
            rowNo: i + 1,
            item_id: itemId,
            typedVal,
            qty: Number(tr.querySelector('.atk-batch-qty')?.value || 0),
            notes: tr.querySelector('.atk-batch-notes')?.value?.trim() || ''
          };
        })
        .filter(r => r.item_id !== '' || r.typedVal !== '');

      if (!selectedRows.length) {
        errBox.textContent = 'Pilih minimal 1 item ATK untuk disimpan.';
        return;
      }
      const unresolvedRow = selectedRows.find(r => !r.item_id);
      if (unresolvedRow) {
        errBox.textContent = `Baris #${unresolvedRow.rowNo}: pilih item "${unresolvedRow.typedVal}" dari daftar saran terlebih dahulu.`;
        return;
      }
      const badQtyRow = selectedRows.find(r => !Number.isFinite(r.qty) || r.qty <= 0);
      if (badQtyRow) {
        errBox.textContent = `Baris #${badQtyRow.rowNo}: Qty harus lebih dari 0.`;
        return;
      }

      try {
        const res = applyStationeryBatchTransactions({
          items,
          ledger: state.stationeryMovements,
          txDate,
          txType,
          department,
          rows: selectedRows,
          createdBy: ctx.profile?.username || 'ADMIN',
          settings: state.settings
        });

        if (ctx.isDemoMode) {
          state.stationeryItems = res.items;
          state.stationeryMovements = res.ledger;
          saveDemoOpsState(state);
        } else {
          const targetIds = [...new Set(res.entries.map(e => e.item_id))];
          const { data: existingDbItems } = await ctx.supabase
            .from('stationery_items')
            .select('id, item_code, item_name')
            .in('id', targetIds);
          const existingIdSet = new Set((existingDbItems || []).map(x => x.id));
          const missingItems = targetIds
            .filter(id => !existingIdSet.has(id))
            .map(id => items.find(it => it.id === id))
            .filter(Boolean)
            .map(toSqlStationeryItemRow);
          if (missingItems.length) {
            const { error: seedErr } = await ctx.supabase
              .from('stationery_items')
              .upsert(missingItems, { onConflict: 'id' });
            if (seedErr) throw seedErr;
          }
          for (const entry of res.entries) {
            const { error } = await ctx.supabase.rpc('record_stationery_transaction', {
              p_item_id: entry.item_id,
              p_tx_type: entry.tx_type,
              p_qty: entry.qty,
              p_tx_date: entry.tx_date,
              p_sloc_raw: entry.sloc_canonical,
              p_sloc_canonical: entry.sloc_canonical,
              p_reference_no: '',
              p_notes: entry.notes,
              p_created_by: entry.created_by
            });
            if (error) throw error;
          }
          invalidateOpsStateCache();
        }
        closeModal();
        await renderStationeryInputView(host, ctx);
        showInlineBanner(host, `${res.entries.length} item ${txType === 'IN' ? 'Barang Masuk' : 'Barang Keluar'} (${department}) berhasil disimpan.`, 'ok');
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Transaksi ditolak.');
      }
    });

    setTimeout(() => {
      batchBody?.querySelector('.atk-batch-search')?.focus();
    }, 30);
  };

  host.querySelector('#ops-atk-open-modal')?.addEventListener('click', openTransactionModal);
}

function renderAtkBarChartSvg(series, scaleMax, ticks) {
  const bars = series.bars || [];
  if (!bars.length) return '<p class="ops-empty-hint">Tidak ada item untuk ditampilkan.</p>';
  const leftPad = 230;
  const rightPad = 56;
  const topPad = 24;
  const bottomPad = 28;
  const rowH = 26;
  const plotW = 360;
  const width = leftPad + plotW + rightPad;
  const height = topPad + bars.length * rowH + bottomPad;

  const gridLines = ticks.map(t => {
    const x = leftPad + (scaleMax > 0 ? (t / scaleMax) * plotW : 0);
    return `
      <line x1="${x.toFixed(1)}" y1="${topPad - 4}" x2="${x.toFixed(1)}" y2="${height - bottomPad}" stroke="var(--line)" stroke-width="1"/>
      <text x="${x.toFixed(1)}" y="${height - 10}" font-size="10" text-anchor="middle" fill="var(--muted)">${t}</text>
    `;
  }).join('');

  const barColor = series.key === 'GLOBAL' ? '#14b8a6' : '#0ea5e9';
  const rowsSvg = bars.map((b, idx) => {
    const y = topPad + idx * rowH;
    const clampedQty = Math.min(scaleMax, Math.max(0, b.qty));
    const w = scaleMax > 0 ? Math.round((clampedQty / scaleMax) * plotW) : 0;
    const labelText = `${b.rank}. ${b.item_name}`;
    const shortLabel = labelText.length > 30 ? `${labelText.slice(0, 29)}…` : labelText;
    return `
      <text x="6" y="${y + 15}" font-size="10.5" fill="var(--ink-2)">${esc(shortLabel)}</text>
      <rect x="${leftPad}" y="${y + 4}" width="${Math.max(b.qty > 0 ? 3 : 0, w)}" height="15" rx="3" fill="${barColor}"></rect>
      <text x="${leftPad + w + 6}" y="${y + 15}" font-size="10.5" font-weight="600" fill="var(--ink)">${b.qty}</text>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="atk-chart-svg" role="img" aria-label="${esc(series.title)}">
      ${gridLines}
      <line x1="${leftPad}" y1="${topPad - 4}" x2="${leftPad}" y2="${height - bottomPad}" stroke="var(--line-strong)" stroke-width="1.2"/>
      ${rowsSvg}
    </svg>
  `;
}

export async function renderStationeryStockView(host, ctx) {
  const state = await loadOpsState(ctx);
  const currentMonthKey = getLocalCurrentMonthKey();
  const activeTab = host.dataset.atkReportTab || 'periodik';
  const periodMonth = host.dataset.atkRepMonth || currentMonthKey;
  const topNVal = activeTab === 'favorites'
    ? (host.dataset.atkFavTopN || 'all')
    : (host.dataset.atkTopN || '10');
  const scaleVal = Number(host.dataset.atkScaleMax || 0);
  const scopeVal = host.dataset.atkChartScope || 'both';
  const chartDept = host.dataset.atkChartDept || 'ALL';
  const searchQ = (host.dataset.atkSearch || '').trim().toLowerCase();

  const availableMonths = [...new Set(
    (state.stationeryMovements || [])
      .map(m => String(m.tx_date || '').slice(0, 7))
      .filter(Boolean)
  )].sort().reverse();
  if (!availableMonths.includes(currentMonthKey)) availableMonths.unshift(currentMonthKey);

  const normalizedItems = normalizeStationeryItems(state.stationeryItems);
  const report = buildStationeryReports({
    items: normalizedItems,
    ledger: state.stationeryMovements,
    monthKey: periodMonth === 'ALL' ? '' : periodMonth,
    settings: state.settings
  });
  const planForStock = buildPurchasePlanSuggestions({
    items: normalizedItems,
    ledger: state.stationeryMovements,
    purchasePeriod: state.settings.stationery?.purchaseHorizon || '1w',
    referenceDate: new Date(),
    settings: state.settings
  });
  const enrichedPeriodik = sortStockPeriodikByFrequency(
    enrichStockPeriodikWithPlan({
      stockPeriodik: report.stockPeriodik,
      planRows: planForStock.rows
    }),
    state.settings?.stationery
  );
  const depts = report.departments;

  const topOptions = [10, 15, 20, 25, 30, 35, 40, 45, 50];
  const scaleOptions = [0, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 500];
  const stkCfg = state.settings.stationery || DEFAULT_OPS_SETTINGS.stationery;
  const freqClass = f => {
    if (f === (stkCfg.frequencyTiers?.veryFastLabel || 'Very Fast Moving')) return 'green';
    if (f === (stkCfg.frequencyTiers?.fastLabel || 'Fast Moving')) return 'teal';
    if (f === (stkCfg.frequencyTiers?.slowLabel || 'Slow Moving')) return 'gold';
    return 'muted';
  };

  const periodFilterHtml = `
    <select id="ops-atk-rep-month" class="input" aria-label="Pilih periode laporan ATK">
      <option value="ALL" ${periodMonth === 'ALL' ? 'selected' : ''}>Periode Global (Semua)</option>
      ${availableMonths.map(mo => `<option value="${esc(mo)}" ${periodMonth === mo ? 'selected' : ''}>Bulan ${esc(mo)}</option>`).join('')}
    </select>
  `;

  const topNSelectHtml = `
    <select id="ops-atk-topn" class="input" aria-label="Jumlah barang terfavorit">
      <option value="all" ${topNVal === 'all' ? 'selected' : ''}>All Rows (Rank 1–Akhir)</option>
      ${topOptions.map(n => `<option value="${n}" ${topNVal === String(n) ? 'selected' : ''}>Top ${n} Barang</option>`).join('')}
    </select>
  `;

  let tabBodyHtml = '';
  let periodikPaged = null;

  if (activeTab === 'periodik') {
    const filtered = enrichedPeriodik.filter(r =>
      !searchQ || r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ)
    );
    const pg = Number(host.dataset.atkPage || 1) || 1;
    const szRaw = host.dataset.atkPageSize || 'all';
    const sz = szRaw === 'all' ? 'all' : (Number(szRaw) || 'all');
    periodikPaged = paginateRows(filtered, pg, sz);
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>1. Report Stock Periodik (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            <input id="ops-atk-search" type="search" class="input" value="${esc(host.dataset.atkSearch || '')}" placeholder="Cari nama item..." aria-label="Cari item">
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap" style="margin-top:12px">
          <table class="atk-compact-table">
            <thead>
              <tr>
                <th class="col-tight c">No</th>
                <th class="col-item">Nama Item</th>
                <th class="num col-tight col-num-fit">Stock Awal</th>
                <th class="num col-tight col-num-fit">Masuk</th>
                <th class="num col-tight col-num-fit">Keluar</th>
                <th class="num col-tight col-num-fit">Saldo Akhir</th>
                <th class="col-tight col-freq-fit">Frekuensi</th>
              </tr>
            </thead>
            <tbody>
              ${periodikPaged.items.length ? periodikPaged.items.map(r => `
                <tr>
                  <td class="col-tight c">${r.no}</td>
                  <td class="col-item"><b>${esc(r.item_name)}</b></td>
                  <td class="num col-tight col-num-fit">${r.openingStock}</td>
                  <td class="num col-tight col-num-fit">${r.inQty}</td>
                  <td class="num col-tight col-num-fit">${r.outQty}</td>
                  <td class="num col-tight col-num-fit"><b>${r.closingStock}</b></td>
                  <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
                </tr>
              `).join('') : '<tr><td colspan="7" class="empty">Tidak ada data item ATK.</td></tr>'}
            </tbody>
          </table>
        </div>
        <div id="ops-stk-pager">${buildOpsPaginationHtml(periodikPaged)}</div>
      </div>
    `;
  } else if (activeTab === 'dept_out') {
    const filtered = report.deptOutReport.rows.filter(r =>
      !searchQ || r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ)
    );
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>2. Report Barang Keluar Per Departemen (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            <input id="ops-atk-search" type="search" class="input" value="${esc(host.dataset.atkSearch || '')}" placeholder="Cari nama item..." aria-label="Cari item">
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-matrix-wrap" style="margin-top:12px">
          <table class="atk-matrix-table atk-matrix-fit">
            <thead>
              <tr>
                <th class="col-tight c">No</th>
                <th class="atk-sticky-item l">Nama Item</th>
                ${depts.map(d => `<th class="col-dept-fit">${esc(d)}</th>`).join('')}
                <th class="num col-tight">Total</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(r => `
                <tr>
                  <td class="col-tight c">${r.no}</td>
                  <td class="atk-sticky-item l"><b>${esc(r.item_name)}</b></td>
                  ${depts.map(d => `<td class="num col-dept-fit">${r.byDept[d] || 0}</td>`).join('')}
                  <td class="num col-tight"><b>${r.total}</b></td>
                </tr>
              `).join('') : `<tr><td colspan="${depts.length + 3}" class="empty">Tidak ada data item ATK.</td></tr>`}
            </tbody>
            <tfoot>
              <tr>
                <th colspan="2" class="l">TOTAL</th>
                ${depts.map(d => `<th class="num col-dept-fit">${report.deptOutReport.totalsByDept[d] || 0}</th>`).join('')}
                <th class="num col-tight">${report.deptOutReport.grandTotal}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'favorites') {
    const favRows = sliceTopFavoriteItems(report.favoriteItems, topNVal);
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>3. Barang Terfavorit (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            ${topNSelectHtml}
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-matrix-wrap" style="margin-top:12px">
          <table class="atk-matrix-table atk-matrix-fit">
            <thead>
              <tr>
                <th class="col-tight c">Rank</th>
                <th class="atk-sticky-item l">Item</th>
                <th class="num col-qty-fit">Total Qty Keluar</th>
                <th class="col-tight c">Satuan</th>
                ${depts.map(d => `<th class="col-dept-fit">${esc(d)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${favRows.length ? favRows.map(r => `
                <tr>
                  <td class="col-tight c"><b>#${r.rank}</b></td>
                  <td class="atk-sticky-item l"><b>${esc(r.item_name)}</b></td>
                  <td class="num col-qty-fit"><b>${r.totalOut}</b></td>
                  <td class="col-tight c">${esc(r.unit)}</td>
                  ${depts.map(d => `<td class="num col-dept-fit">${r.byDept[d] || 0}</td>`).join('')}
                </tr>
              `).join('') : `<tr><td colspan="${depts.length + 4}" class="empty">Tidak ada data barang terfavorit.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    const chartData = buildDepartmentUsageChartData({
      favoriteItems: report.favoriteItems,
      departments: depts,
      topN: topNVal,
      scaleMax: scaleVal,
      scopeMode: scopeVal,
      selectedDept: chartDept
    });
    const seriesCards = [];
    if (chartData.globalSeries) seriesCards.push(chartData.globalSeries);
    chartData.departmentSeries.forEach(ds => seriesCards.push(ds));

    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>4. Grafik Penggunaan per Departemen (Skala 0 – ${chartData.scaleMax})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            ${topNSelectHtml}
            <select id="ops-atk-scale" class="input" aria-label="Skala maksimum grafik">
              ${scaleOptions.map(sc => `<option value="${sc}" ${scaleVal === sc ? 'selected' : ''}>${sc === 0 ? `Skala Auto (0 – ${chartData.scaleMax})` : `Skala 0 – ${sc}`}</option>`).join('')}
            </select>
            <select id="ops-atk-scope" class="input" aria-label="Scope grafik">
              <option value="both" ${scopeVal === 'both' ? 'selected' : ''}>Gabungan (Global + Per Departemen)</option>
              <option value="global" ${scopeVal === 'global' ? 'selected' : ''}>Departemen Global</option>
              <option value="per_dept" ${scopeVal === 'per_dept' ? 'selected' : ''}>Per Departemen</option>
            </select>
            ${scopeVal !== 'global' ? `
              <select id="ops-atk-chart-dept" class="input" aria-label="Filter departemen grafik">
                <option value="ALL" ${chartDept === 'ALL' ? 'selected' : ''}>Semua Departemen (${depts.length})</option>
                ${depts.map(d => `<option value="${esc(d)}" ${chartDept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
              </select>
            ` : ''}
          </div>
        </div>
        <div class="atk-charts-grid">
          ${seriesCards.map(sr => `
            <div class="atk-chart-card">
              <div class="atk-chart-head">
                <b>${esc(sr.title)}</b>
                <span class="pill">${sr.totalQty} Total Keluar</span>
              </div>
              <div class="atk-chart-body">
                ${renderAtkBarChartSvg(sr, chartData.scaleMax, chartData.ticks)}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Report ATK</h2>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:10px">
          <button type="button" class="tab-btn ${activeTab === 'periodik' ? 'active' : ''}" data-atk-tab="periodik">1. Report Stock Periodik</button>
          <button type="button" class="tab-btn ${activeTab === 'dept_out' ? 'active' : ''}" data-atk-tab="dept_out">2. Barang Keluar Per Departemen</button>
          <button type="button" class="tab-btn ${activeTab === 'favorites' ? 'active' : ''}" data-atk-tab="favorites">3. Barang Terfavorit</button>
          <button type="button" class="tab-btn ${activeTab === 'chart' ? 'active' : ''}" data-atk-tab="chart">4. Grafik Penggunaan per Departemen</button>
        </div>
      </div>
      ${tabBodyHtml}
    </div>
  `;

  host.querySelectorAll('[data-atk-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.atkReportTab = btn.dataset.atkTab;
      host.dataset.atkPage = '1';
      renderStationeryStockView(host, ctx);
    });
  });

  host.querySelector('#ops-atk-rep-month')?.addEventListener('change', e => {
    host.dataset.atkRepMonth = e.target.value || currentMonthKey;
    host.dataset.atkPage = '1';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-topn')?.addEventListener('change', e => {
    if (activeTab === 'favorites') {
      host.dataset.atkFavTopN = e.target.value || 'all';
    } else {
      host.dataset.atkTopN = e.target.value || '10';
    }
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-scale')?.addEventListener('change', e => {
    host.dataset.atkScaleMax = e.target.value || '0';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-scope')?.addEventListener('change', e => {
    host.dataset.atkChartScope = e.target.value || 'both';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-chart-dept')?.addEventListener('change', e => {
    host.dataset.atkChartDept = e.target.value || 'ALL';
    renderStationeryStockView(host, ctx);
  });

  let atkTimer = null;
  host.querySelector('#ops-atk-search')?.addEventListener('input', e => {
    host.dataset.atkSearch = e.target.value || '';
    host.dataset.atkPage = '1';
    clearTimeout(atkTimer);
    atkTimer = setTimeout(() => renderStationeryStockView(host, ctx), 160);
  });

  if (periodikPaged) {
    bindOpsPagination(host.querySelector('#ops-stk-pager'), periodikPaged, (nextPage, nextSize) => {
      host.dataset.atkPage = String(nextPage);
      host.dataset.atkPageSize = String(nextSize);
      renderStationeryStockView(host, ctx);
    });
  }

  host.querySelector('#ops-atk-rep-xlsx')?.addEventListener('click', async () => {
    const labelMonth = periodMonth === 'ALL' ? 'Global' : periodMonth;
    if (activeTab === 'periodik') {
      const aoa = [
        ['No', 'Nama Item', 'Stock Awal', 'Masuk', 'Keluar', 'Saldo Akhir', 'Frekuensi'],
        ...enrichedPeriodik.map(r => [r.no, r.item_name, r.openingStock, r.inQty, r.outQty, r.closingStock, r.frequency])
      ];
      await exportSheetXlsx(`Report_Stock_Periodik_${labelMonth}.xlsx`, 'Stock Periodik', aoa);
    } else if (activeTab === 'dept_out') {
      const aoa = [
        ['No', 'Nama Item', ...depts, 'Total'],
        ...report.deptOutReport.rows.map(r => [r.no, r.item_name, ...depts.map(d => r.byDept[d] || 0), r.total]),
        ['', 'TOTAL', ...depts.map(d => report.deptOutReport.totalsByDept[d] || 0), report.deptOutReport.grandTotal]
      ];
      await exportSheetXlsx(`Report_Keluar_Per_Departemen_${labelMonth}.xlsx`, 'Keluar Per Dept', aoa);
    } else if (activeTab === 'favorites') {
      const favRows = sliceTopFavoriteItems(report.favoriteItems, topNVal);
      const aoa = [
        ['Rank', 'Item', 'Total Qty Keluar', 'Satuan', ...depts],
        ...favRows.map(r => [r.rank, r.item_name, r.totalOut, r.unit, ...depts.map(d => r.byDept[d] || 0)])
      ];
      await exportSheetXlsx(`Barang_Terfavorit_${labelMonth}.xlsx`, 'Barang Terfavorit', aoa);
    }
  });
}

function formatIndoLongDate(iso = '') {
  const s = String(iso || getLocalTodayIso()).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return s;
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const monthLabel = months[Math.max(0, Math.min(11, Number(m[2]) - 1))] || m[2];
  return `${Number(m[3])} ${monthLabel} ${m[1]}`;
}

function buildPurchaseRequisitionPrintPagesHtml({ draft, reqRows, periodWindow, stationerySettings }) {
  const { meta, purchaseItems, attachmentItems } = buildPurchaseRequisitionPrintData({
    draft: {
      ...draft,
      periodLabel: periodWindow.periodLabel,
      dateRangeLabel: periodWindow.dateRangeLabel
    },
    reqRows,
    stationerySettings
  });

  const buyBodyHtml = purchaseItems.length
    ? purchaseItems.map(item => `
        <tr>
          <td class="c">${item.no}</td>
          <td class="c nowrap"><code>${esc(item.item_code)}</code></td>
          <td>${esc(item.item_name)}</td>
          <td class="num nowrap">${item.currentStock}${item.baseUnit ? ` ${esc(item.baseUnit)}` : ''}</td>
          <td class="num"><b>${esc(item.purchaseQty)}</b></td>
          <td class="c nowrap">${esc(item.unit)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="6" class="c">Belum ada item dengan Purchase Qty &gt; 0.</td></tr>';

  const buyFootHtml = purchaseItems.length
    ? `
      <tfoot>
        <tr>
          <th colspan="4" class="c">TOTAL ITEM DIBELI</th>
          <th colspan="2" class="c">${purchaseItems.length} ITEM</th>
        </tr>
      </tfoot>
    `
    : '';

  const dateLine = `${esc(meta.locationLabel)}, ${esc(formatIndoLongDate(meta.docDate))}`;
  const sigHtml = `
    <div class="drv-pdf-footer">
      <div class="drv-pdf-sig-col">
        <div class="drv-pdf-loc">${dateLine}</div>
        <div class="drv-pdf-sig-role">${esc(meta.preparedLabel || 'Dibuat oleh,')}</div>
        <div class="drv-pdf-sig-space"></div>
        <div class="drv-pdf-sig-name">${esc(meta.preparedBy.name || '-')}</div>
        <div class="drv-pdf-sig-title">${esc(meta.preparedBy.title || '')}</div>
      </div>
      <div class="drv-pdf-sig-col drv-pdf-sig-right">
        <div class="drv-pdf-loc">&nbsp;</div>
        <div class="drv-pdf-sig-role">${esc(meta.approvedLabel || 'Menyetujui,')}</div>
        <div class="drv-pdf-sig-space"></div>
        <div class="drv-pdf-sig-name">${esc(meta.approvedBy.name || '-')}</div>
        <div class="drv-pdf-sig-title">${esc(meta.approvedBy.title || '')}</div>
      </div>
    </div>
  `;

  const page1Html = `
    <div class="drv-pdf-sheet atk-pr-sheet pkwt-print-sheet">
      <div class="drv-pdf-header atk-pr-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div class="atk-pr-doc-title">${esc(meta.prTitle)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">NO. DRAFT</span>: ${esc(meta.draftCode)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">JUDUL</span>: ${esc(meta.title)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>: ${esc(periodWindow.periodLabel)} (${esc(periodWindow.dateRangeLabel)})</div>
      </div>
      <table class="drv-pdf-table">
        <thead>
          <tr>
            <th style="width:34px">No</th>
            <th style="width:88px">Kode Material</th>
            <th>Nama Item</th>
            <th style="width:94px">Current Stock</th>
            <th style="width:86px">Purchase Qty</th>
            <th style="width:68px">Unit</th>
          </tr>
        </thead>
        <tbody>${buyBodyHtml}</tbody>
        ${buyFootHtml}
      </table>
      ${sigHtml}
    </div>
  `;

  const attachRowsHtml = attachmentItems.length
    ? attachmentItems.map(r => `
          <tr>
            <td class="c">#${r.priority ?? r.rank ?? '-'}</td>
            <td>${esc(r.item_name)}</td>
            <td class="num">${r.currentStock ?? 0}</td>
            <td class="num"><b>${r.periodRequirement ?? 0}</b></td>
            <td class="num">${r.minStock ?? 0}</td>
            <td class="num">${r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas'}</td>
            <td class="c">${esc(r.unit)}</td>
            <td class="num"><b>${r.suggestedPurchaseQty ?? 0}</b></td>
            <td class="c">${esc(r.purchaseUnit)}</td>
            <td class="nowrap">${esc(r.frequency)}</td>
            <td class="num"><b>${r.decisionQty !== '' ? esc(r.decisionQty) : ''}</b></td>
            <td class="c">${esc(r.purchaseUnit)}</td>
          </tr>
        `).join('')
    : '<tr><td colspan="12" class="c">Tidak ada barang dengan suggestion &gt; 0 pada lampiran ini.</td></tr>';

  const page2Html = `
    <div class="atk-pr-attach-sheet pkwt-print-sheet">
      <div class="drv-pdf-header atk-pr-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div class="atk-pr-doc-title">${esc(meta.attachmentTitle)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">NO. DRAFT</span>: ${esc(meta.draftCode)} — ${esc(meta.title)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>: ${esc(periodWindow.periodLabel)} (${esc(periodWindow.dateRangeLabel)})</div>
      </div>
      <table class="drv-pdf-table">
        <thead>
          <tr>
            <th style="width:44px">Priority</th>
            <th>Nama Item</th>
            <th style="width:52px">Stok Saat ini</th>
            <th style="width:68px">${esc(periodWindow.requirementColumnLabel || 'Kebutuhan')}</th>
            <th style="width:52px">Stok Minimal</th>
            <th style="width:62px">Kapasitas Gudang</th>
            <th style="width:46px">Satuan</th>
            <th style="width:60px">Saran Pembelian (Qty)</th>
            <th style="width:60px">Satuan Pembelian</th>
            <th style="width:94px">Keterangan</th>
            <th style="width:62px">Keputusan Pembelian</th>
            <th style="width:46px">Satuan</th>
          </tr>
        </thead>
        <tbody>${attachRowsHtml}</tbody>
      </table>
      ${sigHtml}
    </div>
  `;

  return {
    title: `${meta.prTitle} — ${meta.draftCode}`,
    pagesHtml: `${page1Html}${page2Html}`
  };
}

export async function renderStationeryReportsView(host, ctx) {
  const state = await loadOpsState(ctx);
  const allEmployees = getAllKnownEmployees(ctx);
  const stkCfg = state.settings.stationery;
  const prCfg = stkCfg.prConfig || DEFAULT_OPS_SETTINGS.stationery.prConfig;
  const purchasePeriod = host.dataset.atkPlanPeriod || stkCfg.purchaseHorizon || '1w';
  const topNVal = host.dataset.atkPlanTopN || 'all';
  const searchQ = (host.dataset.atkPlanSearch || '').trim().toLowerCase();
  const mode = host.dataset.atkPlanMode === 'requisition' ? 'requisition' : 'suggestion';
  const drafts = Array.isArray(state.stationeryPrDrafts) ? state.stationeryPrDrafts : [];

  const resolveEmpDefault = (nikCandidate, nameCandidate, fallbackTitle) => {
    const found = allEmployees.find(e =>
      (nikCandidate && compactNik(e.employee_no) === compactNik(nikCandidate)) ||
      (nameCandidate && String(e.full_name || '').trim().toUpperCase().includes(String(nameCandidate).trim().toUpperCase()))
    );
    return {
      nik: found?.employee_no || nikCandidate || '',
      name: found?.full_name || nameCandidate || '',
      title: found?.position || fallbackTitle || ''
    };
  };

  if (!host._prWorkingDraft) {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const todayIso = getLocalTodayIso();
    host._prWorkingDraft = {
      id: '',
      draftCode: buildNextPrDraftCode(drafts, prCfg.draftPrefix || 'PR', todayIso),
      title: prCfg.defaultDraftTitle || 'Purchase Requisition ATK',
      docDate: todayIso,
      locationLabel: prCfg.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef,
      manualItemIds: [],
      rowOverrides: structuredClone(state.stationeryPlanManual || {})
    };
  }
  const editingDecisionIds = host._prEditingDecisionIds || (host._prEditingDecisionIds = new Set());

  const plan = buildPurchasePlanSuggestions({
    items: state.stationeryItems,
    ledger: state.stationeryMovements,
    purchasePeriod,
    referenceDate: new Date(),
    manualOverrides: mode === 'requisition'
      ? (host._prWorkingDraft.rowOverrides || {})
      : (state.stationeryPlanManual || {}),
    settings: state.settings
  });

  const currentStockReport = buildStationeryReports({
    items: normalizeStationeryItems(state.stationeryItems),
    ledger: state.stationeryMovements,
    monthKey: getLocalCurrentMonthKey(),
    settings: state.settings
  });
  const stockPeriodikById = new Map(currentStockReport.stockPeriodik.map(s => [String(s.id), s]));

  const sliced = sliceTopFavoriteItems(plan.rows, topNVal);
  const visibleSuggestionRows = searchQ
    ? sliced.filter(r => r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ))
    : sliced;

  const reqData = buildPurchaseRequisitionWorkspaceRows({
    planRows: plan.rows,
    manualItemIds: host._prWorkingDraft.manualItemIds || [],
    rowOverrides: host._prWorkingDraft.rowOverrides || {},
    stationerySettings: stkCfg,
    defaultDecisionToSuggestion: true,
    stockPeriodikById
  });
  const visibleReqRows = reqData.rows;

  const persistPrDrafts = async nextDrafts => {
    state.stationeryPrDrafts = nextDrafts;
    saveStoredPrDrafts(nextDrafts);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_PR_DRAFTS_KEY, value: nextDrafts }]);
      if (error) throw error;
      invalidateOpsStateCache();
    }
  };

  const draftsListHtml = drafts.length ? `
    <div class="card ops-card atk-pr-drafts-card">
      <div class="ops-head" style="margin-bottom:10px">
        <div>
          <h3 style="margin:0">Draft Purchase Requisition Tersimpan</h3>
        </div>
      </div>
      <div class="atk-pr-draft-list">
        ${drafts.map(d => {
          const isCurrent = host._prWorkingDraft?.id === d.id && mode === 'requisition';
          return `
            <div class="atk-pr-draft-item ${isCurrent ? 'is-active' : ''}" data-draft-id="${esc(d.id)}">
              <div class="atk-pr-draft-main">
                <div class="atk-pr-draft-header-line">
                  <code class="atk-pr-draft-code">${esc(d.draftCode)}</code>
                  <b class="atk-pr-draft-title">${esc(d.title)}</b>
                </div>
                <div class="atk-pr-draft-meta">
                  <span>Periode: <b>${esc(d.periodLabel || d.purchasePeriod || '-')}</b></span>
                  <span>·</span>
                  <span>Tanggal: <b>${esc(d.docDate || '-')}</b></span>
                  <span>·</span>
                  <span>Item dibeli: <b>${Number(d.buyItemCount || 0)}</b></span>
                  <span>·</span>
                  <span>Lampiran: <b>${Number(d.attachedItemCount || 0)} item</b></span>
                </div>
              </div>
              <div class="ops-actions">
                <button type="button" class="btn btn-sm btn-secondary atk-draft-open" data-id="${esc(d.id)}">Buka Draft</button>
                <button type="button" class="btn btn-sm btn-secondary atk-draft-print" data-id="${esc(d.id)}">Print PR</button>
                <button type="button" class="btn btn-sm btn-secondary atk-draft-delete" data-id="${esc(d.id)}">Hapus</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const renderPrDecisionCellHtml = r => {
    const isEditing = editingDecisionIds.has(String(r.id));
    if (isEditing) {
      return `
        <div class="atk-pr-decision-wrap is-editing">
          <input type="number" min="0" step="1" class="input atk-plan-input ops-plan-dec-inp" data-item-id="${esc(r.id)}" data-sug="${esc(r.suggestedPurchaseQty)}" value="${esc(r.decisionQty)}" aria-label="Purchase decision untuk ${esc(r.item_name)}">
          <button type="button" class="btn btn-xs btn-secondary ops-pr-adjust-done" data-adjust-done="${esc(r.id)}">OK</button>
        </div>
      `;
    }
    return `
      <div class="atk-pr-decision-wrap">
        <span class="atk-pr-decision-val${r.isDecisionAdjusted ? ' is-adjusted' : ''}"><b>${esc(r.decisionQty)}</b></span>
        <button type="button" class="btn btn-xs btn-secondary ops-pr-adjust-btn" data-adjust-item="${esc(r.id)}">Sesuaikan Pembelian</button>
      </div>
    `;
  };

  const freqClass = f => {
    if (f === (stkCfg.frequencyTiers?.veryFastLabel || 'Very Fast Moving')) return 'green';
    if (f === (stkCfg.frequencyTiers?.fastLabel || 'Fast Moving')) return 'teal';
    if (f === (stkCfg.frequencyTiers?.slowLabel || 'Slow Moving')) return 'gold';
    return 'muted';
  };

  if (mode === 'requisition') {
    host.innerHTML = `
      <div class="ops-stack">
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h2>Plan Purchase Requisition</h2>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-secondary" id="ops-pr-back">&larr; Kembali ke Suggestion</button>
              <button type="button" class="btn btn-secondary" id="ops-pr-save-draft">Simpan Draft</button>
              <button type="button" class="btn btn-primary" id="ops-pr-print">Print Purchase Requisition</button>
            </div>
          </div>

          <div class="ops-form-grid atk-pr-controls-grid" style="margin-top:12px">
            <label class="ops-field">
              <span>Purchase Period</span>
              <select id="ops-plan-period" class="input">
                <option value="1w" ${purchasePeriod === '1w' ? 'selected' : ''}>Weekly</option>
                <option value="2w" ${purchasePeriod === '2w' ? 'selected' : ''}>Bi-Weekly (2 Weeks)</option>
                <option value="1m" ${purchasePeriod === '1m' ? 'selected' : ''}>Monthly</option>
              </select>
            </label>
            <label class="ops-field atk-plan-window-field">
              <span>Planning Window</span>
              <input type="text" class="input atk-plan-window-input" value="${esc(plan.window.dateRangeLabel)}" readonly>
            </label>
            <div class="ops-field">
              <span>Tambah Item Manual</span>
              <div class="atk-pr-add-manual">
                <select id="pr-manual-item-sel" class="input" ${reqData.availableToAdd.length ? '' : 'disabled'}>
                  ${reqData.availableToAdd.length
                    ? '<option value="">-- Pilih item untuk ditambah --</option>' + reqData.availableToAdd.map(r => `<option value="${esc(r.id)}">Rank #${r.favRank ?? r.rank} · ${esc(r.item_name)} (Stok: ${r.currentStock} ${esc(r.unit)})</option>`).join('')
                    : '<option value="">Semua item sudah masuk daftar</option>'}
                </select>
                <button type="button" class="btn btn-secondary" id="pr-manual-item-add" ${reqData.availableToAdd.length ? '' : 'disabled'}>+ Tambah</button>
              </div>
            </div>
          </div>
        </div>

        ${draftsListHtml}

        <div class="card ops-card">
          <div class="table-wrap">
            <table class="atk-pr-table atk-compact-table">
              <thead>
                <tr>
                  <th class="col-tight c">Priority</th>
                  <th class="col-item">Nama Item</th>
                  <th class="num col-tight col-num-fit">Stok Saat ini</th>
                  <th class="num col-tight col-num-fit">${esc(plan.window.requirementColumnLabel)}</th>
                  <th class="num col-tight col-num-fit">Stok Minimal</th>
                  <th class="num col-tight col-num-fit">Kapasitas Gudang</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                  <th class="num col-tight col-num-fit">Saran Pembelian (Qty)</th>
                  <th class="col-tight col-unit-fit">Satuan Pembelian</th>
                  <th class="col-tight col-freq-fit">Keterangan</th>
                  <th class="num col-tight">Keputusan Pembelian</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                </tr>
              </thead>
              <tbody>
                ${visibleReqRows.length ? visibleReqRows.map(r => `
                  <tr data-plan-id="${esc(r.id)}">
                    <td class="col-tight c nowrap">
                      <b>#${r.priority ?? r.rank}</b>
                      ${r.isManualAdded ? `<button type="button" class="btn btn-xs btn-secondary pr-manual-remove" data-item-id="${esc(r.id)}" title="Keluarkan item manual" style="margin-left:4px;padding:1px 6px">×</button>` : ''}
                    </td>
                    <td class="col-item"><b>${esc(r.item_name)}</b>${r.frequencyMultiplier === 1.5 ? ' <span class="pill teal">×1.5</span>' : ''}</td>
                    <td class="num col-tight col-num-fit">${r.currentStock}</td>
                    <td class="num col-tight col-num-fit"><b>${r.periodRequirement}</b></td>
                    <td class="num col-tight col-num-fit">${r.minStock}</td>
                    <td class="num col-tight col-num-fit">${r.warehouseCapacity > 0 ? r.warehouseCapacity : '<span class="ops-muted">Tak Terbatas</span>'}</td>
                    <td class="col-tight col-unit-fit">${esc(r.unit)}</td>
                    <td class="num col-tight col-num-fit"><b>${r.suggestedPurchaseQty}</b></td>
                    <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
                    <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
                    <td class="num col-tight atk-pr-decision-cell" data-dec-cell="${esc(r.id)}">${renderPrDecisionCellHtml(r)}</td>
                    <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
                  </tr>
                `).join('') : '<tr><td colspan="12" class="empty">Belum ada barang dengan suggestion tidak nol. Catat barang keluar atau tambahkan item manual di atas.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } else {
    host.innerHTML = `
      <div class="ops-stack">
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h2>Purchase Plan Suggestion</h2>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-secondary" id="ops-srep-atk-print">Print Plan</button>
              <button type="button" class="btn btn-secondary" id="ops-srep-atk-xlsx">Export Excel</button>
              <button type="button" class="btn btn-primary" id="ops-pr-create-btn">+ Buat Plan Purchase Requisition</button>
            </div>
          </div>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Purchase Period</span>
              <select id="ops-plan-period" class="input">
                <option value="1w" ${purchasePeriod === '1w' ? 'selected' : ''}>Weekly</option>
                <option value="2w" ${purchasePeriod === '2w' ? 'selected' : ''}>Bi-Weekly (2 Weeks)</option>
                <option value="1m" ${purchasePeriod === '1m' ? 'selected' : ''}>Monthly</option>
              </select>
            </label>
            <label class="ops-field atk-plan-window-field">
              <span>Next Planning Window</span>
              <input type="text" class="input atk-plan-window-input" id="ops-plan-window" value="${esc(plan.window.dateRangeLabel)}" readonly>
            </label>
            <label class="ops-field">
              <span>Show Rows</span>
              <select id="ops-plan-topn" class="input">
                <option value="all" ${topNVal === 'all' ? 'selected' : ''}>All Rows (${plan.rows.length})</option>
                <option value="15" ${topNVal === '15' ? 'selected' : ''}>Top 15</option>
                <option value="25" ${topNVal === '25' ? 'selected' : ''}>Top 25</option>
                <option value="50" ${topNVal === '50' ? 'selected' : ''}>Top 50</option>
              </select>
            </label>
            <label class="ops-field">
              <span>Search Item</span>
              <input type="search" id="ops-plan-search" class="input" value="${esc(host.dataset.atkPlanSearch || '')}" placeholder="Filter item name...">
            </label>
          </div>
        </div>

        ${draftsListHtml}

        <div class="card ops-card">
          <div class="table-wrap">
            <table class="atk-compact-table">
              <thead>
                <tr>
                  <th class="col-tight c">Priority</th>
                  <th class="col-item">Nama Item</th>
                  <th class="num col-tight col-num-fit">Stok Saat ini</th>
                  <th class="num col-tight col-num-fit">${esc(plan.window.requirementColumnLabel)}</th>
                  <th class="num col-tight col-num-fit">Stok Minimal</th>
                  <th class="num col-tight col-num-fit">Kapasitas Gudang</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                  <th class="num col-tight col-num-fit">Saran Pembelian (Qty)</th>
                  <th class="col-tight col-unit-fit">Satuan Pembelian</th>
                  <th class="col-tight col-freq-fit">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                ${visibleSuggestionRows.length ? visibleSuggestionRows.map(r => `
                  <tr data-plan-id="${esc(r.id)}">
                    <td class="col-tight c"><b>#${r.priority ?? r.rank}</b></td>
                    <td class="col-item"><b>${esc(r.item_name)}</b>${r.frequencyMultiplier === 1.5 ? ' <span class="pill teal">×1.5</span>' : ''}</td>
                    <td class="num col-tight col-num-fit">${r.currentStock}</td>
                    <td class="num col-tight col-num-fit"><b>${r.periodRequirement}</b></td>
                    <td class="num col-tight col-num-fit">${r.minStock}</td>
                    <td class="num col-tight col-num-fit">${r.warehouseCapacity > 0 ? r.warehouseCapacity : '<span class="ops-muted">Tak Terbatas</span>'}</td>
                    <td class="col-tight col-unit-fit">${esc(r.unit)}</td>
                    <td class="num col-tight col-num-fit"><b>${r.suggestedPurchaseQty}</b></td>
                    <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
                    <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
                  </tr>
                `).join('') : '<tr><td colspan="10" class="empty">No items match the current filter.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  host.querySelector('#ops-plan-period')?.addEventListener('change', e => {
    host.dataset.atkPlanPeriod = e.target.value || '1w';
    renderStationeryReportsView(host, ctx);
  });

  host.querySelector('#ops-plan-topn')?.addEventListener('change', e => {
    host.dataset.atkPlanTopN = e.target.value || 'all';
    renderStationeryReportsView(host, ctx);
  });

  let planSearchTimer = null;
  host.querySelector('#ops-plan-search')?.addEventListener('input', e => {
    host.dataset.atkPlanSearch = e.target.value || '';
    clearTimeout(planSearchTimer);
    planSearchTimer = setTimeout(() => renderStationeryReportsView(host, ctx), 160);
  });

  host.querySelector('#ops-pr-create-btn')?.addEventListener('click', () => {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const todayIso = getLocalTodayIso();
    host._prWorkingDraft = {
      id: '',
      draftCode: buildNextPrDraftCode(drafts, prCfg.draftPrefix || 'PR', todayIso),
      title: `${prCfg.defaultDraftTitle || 'Purchase Requisition ATK'} (${plan.window.periodLabel})`,
      docDate: todayIso,
      locationLabel: prCfg.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef,
      manualItemIds: [],
      rowOverrides: {}
    };
    host._prEditingDecisionIds = new Set();
    host.dataset.atkPlanMode = 'requisition';
    renderStationeryReportsView(host, ctx);
  });

  host.querySelector('#ops-pr-back')?.addEventListener('click', () => {
    host.dataset.atkPlanMode = 'suggestion';
    renderStationeryReportsView(host, ctx);
  });

  const wdRef = host._prWorkingDraft;
  const syncDraftWithPrConfig = target => {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    return {
      ...target,
      draftCode: String(target.draftCode || '').trim() || buildNextPrDraftCode(drafts, prCfg.draftPrefix || 'PR', target.docDate),
      title: String(target.title || '').trim() || `${prCfg.defaultDraftTitle || 'Purchase Requisition ATK'} (${plan.window.periodLabel})`,
      docDate: target.docDate || getLocalTodayIso(),
      locationLabel: prCfg.locationLabel || target.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef
    };
  };

  host.querySelector('#pr-manual-item-add')?.addEventListener('click', () => {
    const itemId = host.querySelector('#pr-manual-item-sel')?.value;
    if (!itemId) return;
    if (!Array.isArray(wdRef.manualItemIds)) wdRef.manualItemIds = [];
    if (!wdRef.manualItemIds.includes(itemId)) wdRef.manualItemIds.push(itemId);
    renderStationeryReportsView(host, ctx);
  });

  host.querySelectorAll('.pr-manual-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.itemId;
      wdRef.manualItemIds = (wdRef.manualItemIds || []).filter(x => x !== id);
      renderStationeryReportsView(host, ctx);
    });
  });

  // Row input bindings in Requisition mode
  const updateWorkingRow = (itemId, field, value) => {
    if (!wdRef.rowOverrides) wdRef.rowOverrides = {};
    const prevRow = { ...(wdRef.rowOverrides[itemId] || {}) };
    if (field === 'minPurchase') {
      prevRow.minPurchase = Math.max(1, Number(value) || 1);
    } else if (field === 'decisionQty') {
      prevRow.decisionQty = value === '' ? '' : String(Math.max(0, Number(value) || 0));
    } else if (field === 'note') {
      prevRow.note = String(value || '');
    }
    wdRef.rowOverrides[itemId] = prevRow;
  };

  const reqRowById = new Map(visibleReqRows.map(r => [String(r.id), r]));
  const prTable = host.querySelector('.atk-pr-table');
  prTable?.addEventListener('click', e => {
    const adjBtn = e.target.closest('.ops-pr-adjust-btn');
    if (adjBtn) {
      const itemId = String(adjBtn.dataset.adjustItem || '');
      const rowObj = reqRowById.get(itemId);
      const cell = adjBtn.closest('.atk-pr-decision-cell');
      if (!rowObj || !cell) return;
      editingDecisionIds.add(itemId);
      const curDec = wdRef.rowOverrides?.[itemId]?.decisionQty ?? rowObj.decisionQty;
      cell.innerHTML = renderPrDecisionCellHtml({ ...rowObj, decisionQty: curDec });
      const inp = cell.querySelector('.ops-plan-dec-inp');
      inp?.focus();
      inp?.select();
      return;
    }
    const doneBtn = e.target.closest('.ops-pr-adjust-done');
    if (doneBtn) {
      const itemId = String(doneBtn.dataset.adjustDone || '');
      const rowObj = reqRowById.get(itemId);
      const cell = doneBtn.closest('.atk-pr-decision-cell');
      if (!rowObj || !cell) return;
      editingDecisionIds.delete(itemId);
      const curDecRaw = wdRef.rowOverrides?.[itemId]?.decisionQty;
      const curDec = curDecRaw !== undefined && curDecRaw !== '' ? String(curDecRaw) : String(rowObj.suggestedPurchaseQty);
      const isAdj = curDec !== String(rowObj.suggestedPurchaseQty);
      cell.innerHTML = renderPrDecisionCellHtml({ ...rowObj, decisionQty: curDec, isDecisionAdjusted: isAdj });
    }
  });

  prTable?.addEventListener('input', e => {
    const inp = e.target.closest('.ops-plan-dec-inp');
    if (!inp) return;
    updateWorkingRow(inp.dataset.itemId, 'decisionQty', inp.value);
  });

  prTable?.addEventListener('keydown', e => {
    const inp = e.target.closest('.ops-plan-dec-inp');
    if (!inp || e.key !== 'Enter') return;
    e.preventDefault();
    inp.closest('.atk-pr-decision-cell')?.querySelector('.ops-pr-adjust-done')?.click();
  });

  // Save Draft
  host.querySelector('#ops-pr-save-draft')?.addEventListener('click', async () => {
    const synced = syncDraftWithPrConfig(wdRef);
    const code = synced.draftCode;
    const title = synced.title;
    const liveReqData = buildPurchaseRequisitionWorkspaceRows({
      planRows: plan.rows,
      manualItemIds: wdRef.manualItemIds || [],
      rowOverrides: wdRef.rowOverrides || {},
      stationerySettings: stkCfg,
      defaultDecisionToSuggestion: true,
      stockPeriodikById
    });
    const buyItemCount = liveReqData.rows.filter(r => r.decisionQty !== '' && Number(r.decisionQty) > 0).length;
    const nowIso = new Date().toISOString();
    const draftId = wdRef.id || `pr-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existing = drafts.find(d => d.id === draftId);

    const record = {
      id: draftId,
      draftCode: code,
      title,
      purchasePeriod,
      periodLabel: plan.window.periodLabel,
      docDate: synced.docDate || getLocalTodayIso(),
      locationLabel: synced.locationLabel,
      preparedBy: synced.preparedBy,
      approvedBy: synced.approvedBy,
      manualItemIds: [...(wdRef.manualItemIds || [])],
      rowOverrides: structuredClone(wdRef.rowOverrides || {}),
      buyItemCount,
      attachedItemCount: liveReqData.rows.length,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };
    wdRef.id = draftId;
    wdRef.draftCode = code;
    wdRef.title = title;
    wdRef.preparedBy = synced.preparedBy;
    wdRef.approvedBy = synced.approvedBy;

    const nextDrafts = [record, ...drafts.filter(d => d.id !== draftId)];
    try {
      await persistPrDrafts(nextDrafts);
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, `Draft "${code} — ${title}" berhasil disimpan.`, 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal menyimpan draft PR: ${formatAppError(err)}`, 'error');
    }
  });

  // Print 2-part Purchase Requisition + Lampiran
  host.querySelector('#ops-pr-print')?.addEventListener('click', () => {
    const synced = syncDraftWithPrConfig(wdRef);
    const liveReqData = buildPurchaseRequisitionWorkspaceRows({
      planRows: plan.rows,
      manualItemIds: wdRef.manualItemIds || [],
      rowOverrides: wdRef.rowOverrides || {},
      stationerySettings: stkCfg,
      defaultDecisionToSuggestion: true,
      stockPeriodikById
    });
    const { title, pagesHtml } = buildPurchaseRequisitionPrintPagesHtml({
      draft: synced,
      reqRows: liveReqData.rows,
      periodWindow: plan.window,
      stationerySettings: stkCfg
    });
    openDomPrintPreview({
      title,
      pagesHtml,
      landscape: true,
      mixed: true
    });
  });

  // Draft Library item actions
  host.querySelectorAll('.atk-draft-open').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = drafts.find(d => d.id === btn.dataset.id);
      if (!target) return;
      host._prWorkingDraft = structuredClone(target);
      host._prEditingDecisionIds = new Set();
      host.dataset.atkPlanPeriod = target.purchasePeriod || '1w';
      host.dataset.atkPlanMode = 'requisition';
      renderStationeryReportsView(host, ctx);
    });
  });

  host.querySelectorAll('.atk-draft-print').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = drafts.find(d => d.id === btn.dataset.id);
      if (!target) return;
      const dPlan = buildPurchasePlanSuggestions({
        items: state.stationeryItems,
        ledger: state.stationeryMovements,
        purchasePeriod: target.purchasePeriod || '1w',
        referenceDate: new Date(),
        manualOverrides: target.rowOverrides || {},
        settings: state.settings
      });
      const dReq = buildPurchaseRequisitionWorkspaceRows({
        planRows: dPlan.rows,
        manualItemIds: target.manualItemIds || [],
        rowOverrides: target.rowOverrides || {},
        stationerySettings: stkCfg,
        defaultDecisionToSuggestion: true,
        stockPeriodikById
      });
      const { title, pagesHtml } = buildPurchaseRequisitionPrintPagesHtml({
        draft: syncDraftWithPrConfig(target),
        reqRows: dReq.rows,
        periodWindow: dPlan.window,
        stationerySettings: stkCfg
      });
      openDomPrintPreview({ title, pagesHtml, landscape: true, mixed: true });
    });
  });

  host.querySelectorAll('.atk-draft-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const nextDrafts = drafts.filter(d => d.id !== id);
      if (host._prWorkingDraft?.id === id) host._prWorkingDraft.id = '';
      try {
        await persistPrDrafts(nextDrafts);
        await renderStationeryReportsView(host, ctx);
        showInlineBanner(host, 'Draft Purchase Requisition dihapus.', 'ok');
      } catch (err) {
        showInlineBanner(host, `Gagal menghapus draft PR: ${formatAppError(err)}`, 'error');
      }
    });
  });

  // Export & Print Plan in Suggestion mode
  host.querySelector('#ops-srep-atk-xlsx')?.addEventListener('click', async () => {
    const aoa = [
      ['Purchase Period', plan.window.periodLabel, 'Planning Window', plan.window.dateRangeLabel],
      ['Priority', 'Nama Item', 'Stok Saat ini', plan.window.requirementColumnLabel, 'Stok Minimal', 'Kapasitas Gudang', 'Satuan', 'Saran Pembelian (Qty)', 'Satuan Pembelian', 'Keterangan'],
      ...visibleSuggestionRows.map(r => [
        r.priority ?? r.rank,
        r.item_name,
        r.currentStock,
        r.periodRequirement,
        r.minStock,
        r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas',
        r.unit,
        r.suggestedPurchaseQty,
        r.purchaseUnit,
        r.frequency
      ])
    ];
    await exportSheetXlsx(`Purchase_Plan_Suggestion_${plan.window.startDate}.xlsx`, 'Purchase Plan', aoa);
  });

  host.querySelector('#ops-srep-atk-print')?.addEventListener('click', () => {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const prSig = {
      leftLabel: prCfg.preparedLabel || 'Dibuat oleh,',
      leftName: prepDef.name || '-',
      leftTitle: prepDef.title || '',
      rightLabel: prCfg.approvedLabel || 'Menyetujui,',
      rightName: appDef.name || '-',
      rightTitle: appDef.title || ''
    };
    const rowsHtml = visibleSuggestionRows.map(r => `
      <tr>
        <td class="c">#${r.priority ?? r.rank}</td>
        <td>${esc(r.item_name)}</td>
        <td class="num">${r.currentStock}</td>
        <td class="num">${r.periodRequirement}</td>
        <td class="num">${r.minStock}</td>
        <td class="num">${r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas'}</td>
        <td class="c">${esc(r.unit)}</td>
        <td class="num"><b>${r.suggestedPurchaseQty}</b></td>
        <td class="c">${esc(r.purchaseUnit)}</td>
        <td class="nowrap">${esc(r.frequency)}</td>
      </tr>
    `).join('');
    openPrintHtml(
      `Purchase Plan Suggestion (${plan.window.periodLabel})`,
      `
        <div class="drv-pdf-header atk-pr-header">
          <div>PT. MITRA BINAMANDIRI MAKMUR</div>
          <div class="atk-pr-doc-title">PURCHASE PLAN SUGGESTION</div>
          <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>: ${esc(plan.window.periodLabel)} (${esc(plan.window.dateRangeLabel)})</div>
        </div>
        <table class="drv-pdf-table">
          <thead>
            <tr>
              <th style="width:44px">Priority</th>
              <th>Nama Item</th>
              <th style="width:52px">Stok Saat ini</th>
              <th style="width:70px">${esc(plan.window.requirementColumnLabel)}</th>
              <th style="width:52px">Stok Minimal</th>
              <th style="width:62px">Kapasitas Gudang</th>
              <th style="width:46px">Satuan</th>
              <th style="width:60px">Saran Pembelian (Qty)</th>
              <th style="width:60px">Satuan Pembelian</th>
              <th style="width:94px">Keterangan</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${renderTwoSignatoriesHtml(prSig, prCfg.locationLabel || 'Pasuruan', formatIndoLongDate(getLocalTodayIso()))}
      `,
      true
    );
  });
}

export async function renderStationeryMaterialsView(host, ctx) {
  const state = await loadOpsState(ctx);
  const activeTab = host.dataset.matTab || 'materials';
  const items = normalizeStationeryItems(state.stationeryItems);
  const departments = state.stationeryDepartments?.length
    ? state.stationeryDepartments
    : normalizeStationeryDepartments(SEED_STATIONERY_DEPARTMENTS, state.settings.stationery.canonicalSlocs);
  const searchQ = (host.dataset.matSearch || '').trim().toLowerCase();
  const lastSavedMatId = host.dataset.matSavedId || '';
  const lastSavedDeptId = host.dataset.deptSavedId || '';
  const matPage = Number(host.dataset.matPage || 1) || 1;
  const matPageSize = host.dataset.matPageSize === 'all' ? 'all' : (Number(host.dataset.matPageSize) || 25);

  document.getElementById('ops-mat-edit-modal')?.remove();
  document.getElementById('ops-mat-del-modal')?.remove();
  document.getElementById('ops-dept-edit-modal')?.remove();

  const nextMatCode = generateNextMaterialCode(items);
  const nextDeptCode = generateNextDepartmentCode(departments);
  const unitOptions = ['PCS', 'PACK', 'RIM', 'BOX', 'SET', 'BOTOL', 'ROLL', 'BUAH'];
  const buildUnitSelectOptions = selectedVal => {
    const val = String(selectedVal || 'PCS').trim().toUpperCase();
    return [
      ...unitOptions.map(u => `<option value="${u}" ${val === u ? 'selected' : ''}>${u}</option>`),
      !unitOptions.includes(val) ? `<option value="${esc(val)}" selected>${esc(val)}</option>` : ''
    ].join('');
  };

  const filteredItems = searchQ
    ? items.filter(it => it.item_name.toLowerCase().includes(searchQ) || it.item_code.includes(searchQ))
    : items;
  const pagedItems = paginateRows(filteredItems, matPage, matPageSize);

  const persistDepartmentsState = async () => {
    state.settings.stationery.canonicalSlocs = state.stationeryDepartments.map(d => d.name);
    saveStoredDepartments(state.stationeryDepartments);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [
        { key: STATIONERY_DEPTS_KEY, value: state.stationeryDepartments },
        { key: OPS_SETTINGS_KEY, value: state.settings }
      ]);
      if (error) throw error;
      invalidateOpsStateCache();
    }
  };

  const persistMaterialUpdate = async updatedList => {
    state.stationeryItems = normalizeStationeryItems(updatedList);
    const nextMeta = extractMaterialMetaMap(state.stationeryItems);
    saveStoredMaterialMeta(nextMeta);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const targetItem = state.stationeryItems.find(it => it.id === host.dataset.matSavedId);
      if (targetItem) {
        const { error: itemErr } = await ctx.supabase.from('stationery_items').upsert(toSqlStationeryItemRow(targetItem), { onConflict: 'id' });
        if (itemErr) throw itemErr;
      }
      const { error: metaErr } = await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
      if (metaErr) throw metaErr;
      invalidateOpsStateCache();
    }
  };

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Material Management</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary" id="mat-reset-stock-btn">Reset Stok &amp; Transaksi ATK (0)</button>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:10px">
          <button type="button" class="tab-btn ${activeTab === 'materials' ? 'active' : ''}" data-mat-tab="materials">1. Daftar Material (${items.length})</button>
          <button type="button" class="tab-btn ${activeTab === 'departments' ? 'active' : ''}" data-mat-tab="departments">2. Daftar Departemen (${departments.length})</button>
        </div>
      </div>

      ${activeTab === 'materials' ? `
        <div class="card ops-card">
          <h3>Tambah Material Baru</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Kode Material (5 Angka)</span>
              <input id="mat-add-code" type="text" maxlength="5" class="input" value="${esc(nextMatCode)}" placeholder="10122">
            </label>
            <label class="ops-field">
              <span>Nama Item</span>
              <input id="mat-add-name" type="text" class="input" placeholder="Nama material ATK">
            </label>
            <label class="ops-field">
              <span>Satuan</span>
              <select id="mat-add-unit" class="input">
                ${buildUnitSelectOptions('PCS')}
              </select>
            </label>
            <label class="ops-field">
              <span>Satuan Pembelian</span>
              <select id="mat-add-punit" class="input">
                ${buildUnitSelectOptions('PACK')}
              </select>
            </label>
            <label class="ops-field">
              <span>Konversi (1 Sat Beli =)</span>
              <input id="mat-add-conv" type="number" min="1" step="1" class="input" value="1" placeholder="Contoh: 36">
            </label>
            <label class="ops-field">
              <span>Kapasitas Gudang (0 = Tak Terbatas)</span>
              <input id="mat-add-cap" type="number" min="0" step="1" class="input" value="0" placeholder="Contoh: 360">
            </label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-primary" id="mat-add-save">Tambah Material</button>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <div class="ops-head">
            <h3>1. Daftar Material</h3>
            <div class="ops-actions">
              <input id="mat-search" type="search" class="input" value="${esc(host.dataset.matSearch || '')}" placeholder="Cari kode atau nama material..." aria-label="Cari material">
            </div>
          </div>
          <div class="table-wrap" style="margin-top:12px">
            <table>
              <thead>
                <tr>
                  <th style="width:120px">Kode Material</th>
                  <th>Nama Item</th>
                  <th style="width:96px">Satuan</th>
                  <th style="width:140px">Satuan Pembelian</th>
                  <th style="width:170px">Konversi (1 Sat Beli =)</th>
                  <th class="num" style="width:150px">Kapasitas Gudang</th>
                  <th style="width:210px">Aksi</th>
                </tr>
              </thead>
              <tbody id="mat-tbody">
                ${pagedItems.items.length ? pagedItems.items.map(it => {
                  const isSaved = it.id === lastSavedMatId;
                  const capVal = Math.max(0, Number(it.warehouse_capacity) || 0);
                  return `
                    <tr data-mat-id="${esc(it.id)}" class="${isSaved ? 'is-row-saved' : ''}">
                      <td><code>${esc(it.item_code)}</code></td>
                      <td><b>${esc(it.item_name)}</b></td>
                      <td>${esc(it.unit)}</td>
                      <td>${esc(it.purchase_unit)}</td>
                      <td><b>${Math.max(1, Number(it.conversion_qty) || 1)}</b> ${esc(it.unit)}</td>
                      <td class="num">${capVal > 0 ? `<b>${capVal}</b> ${esc(it.unit)}` : '<span class="ops-muted">Tak Terbatas</span>'}</td>
                      <td>
                        <div class="ops-inline-actions">
                          <button type="button" class="btn btn-sm btn-secondary mat-edit-btn" data-id="${esc(it.id)}" aria-label="Edit ${esc(it.item_name)}">Edit</button>
                          <button type="button" class="btn btn-sm btn-secondary mat-del-btn" data-id="${esc(it.id)}" aria-label="Hapus ${esc(it.item_name)}">Hapus</button>
                          ${isSaved ? '<span class="pill green mat-saved-pill">✓ Tersimpan</span>' : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : '<tr><td colspan="7" class="empty">Tidak ada material yang cocok dengan pencarian.</td></tr>'}
              </tbody>
            </table>
          </div>
          <div id="mat-pagination-slot">${buildOpsPaginationHtml(pagedItems)}</div>
        </div>
      ` : `
        <div class="card ops-card">
          <h3>Tambah Departemen Baru</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Kode Departemen (3 Angka)</span>
              <input id="dept-add-code" type="text" maxlength="3" class="input" value="${esc(nextDeptCode)}" placeholder="116">
            </label>
            <label class="ops-field">
              <span>Nama Departemen</span>
              <input id="dept-add-name" type="text" class="input" placeholder="NAMA DEPARTEMEN">
            </label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-primary" id="dept-add-save">Tambah Departemen</button>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <h3>2. Daftar Departemen</h3>
          <div class="table-wrap" style="margin-top:12px">
            <table>
              <thead>
                <tr>
                  <th style="width:160px">Kode Departemen</th>
                  <th>Nama Departemen</th>
                  <th style="width:210px">Aksi</th>
                </tr>
              </thead>
              <tbody id="dept-tbody">
                ${departments.map(d => {
                  const isSaved = d.id === lastSavedDeptId;
                  return `
                    <tr data-dept-id="${esc(d.id)}" class="${isSaved ? 'is-row-saved' : ''}">
                      <td><code>${esc(d.dept_code)}</code></td>
                      <td><b>${esc(d.name)}</b></td>
                      <td>
                        <div class="ops-inline-actions">
                          <button type="button" class="btn btn-sm btn-secondary dept-edit-btn" data-id="${esc(d.id)}" aria-label="Edit ${esc(d.name)}">Edit</button>
                          <button type="button" class="btn btn-sm btn-secondary dept-row-del" data-id="${esc(d.id)}" aria-label="Hapus ${esc(d.name)}">Hapus</button>
                          ${isSaved ? '<span class="pill green mat-saved-pill">✓ Tersimpan</span>' : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    </div>
  `;

  bindOpsPagination(host.querySelector('#mat-pagination-slot'), pagedItems, (nextPage, nextSize) => {
    host.dataset.matPage = String(nextPage);
    host.dataset.matPageSize = String(nextSize);
    renderStationeryMaterialsView(host, ctx);
  });

  host.querySelectorAll('[data-mat-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.matTab = btn.dataset.matTab;
      renderStationeryMaterialsView(host, ctx);
    });
  });

  host.querySelector('#mat-reset-stock-btn')?.addEventListener('click', async () => {
    const btn = host.querySelector('#mat-reset-stock-btn');
    if (!btn) return;
    if (btn.dataset.armed !== '1') {
      btn.dataset.armed = '1';
      btn.textContent = 'Klik Lagi untuk Konfirmasi Reset (0)';
      setTimeout(() => {
        if (btn.isConnected) {
          btn.dataset.armed = '';
          btn.textContent = 'Reset Stok & Transaksi ATK (0)';
        }
      }, 4500);
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Mereset...';
    try {
      await clearStationeryStockAndMovementsAction(ctx);
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, 'Seluruh transaksi ATK dan saldo stok berhasil dikosongkan ke 0 (Daftar Material tetap aman).', 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal mereset stok ATK.'), 'error');
    }
  });

  let matSearchTimer = null;
  host.querySelector('#mat-search')?.addEventListener('input', e => {
    host.dataset.matSearch = e.target.value || '';
    host.dataset.matPage = '1';
    clearTimeout(matSearchTimer);
    matSearchTimer = setTimeout(() => renderStationeryMaterialsView(host, ctx), 160);
  });

  host.querySelector('#mat-add-save')?.addEventListener('click', async () => {
    const btn = host.querySelector('#mat-add-save');
    const rawCode = host.querySelector('#mat-add-code')?.value?.trim() || nextMatCode;
    const rawName = host.querySelector('#mat-add-name')?.value?.trim().toUpperCase() || '';
    const unit = host.querySelector('#mat-add-unit')?.value || 'PCS';
    const pUnit = host.querySelector('#mat-add-punit')?.value || deriveDefaultPurchaseUnit(rawName, unit);
    const convQty = Math.max(1, Number(host.querySelector('#mat-add-conv')?.value || 1) || 1);
    const warehouseCapacity = Math.max(0, Math.round(Number(host.querySelector('#mat-add-cap')?.value || 0) || 0));
    if (!/^\d{5}$/.test(rawCode)) {
      showInlineBanner(host, 'Kode Material harus tepat 5 angka.', 'error');
      return;
    }
    if (!rawName) {
      showInlineBanner(host, 'Nama Item wajib diisi.', 'error');
      return;
    }
    if (items.some(it => it.item_code === rawCode)) {
      showInlineBanner(host, `Kode Material ${rawCode} sudah digunakan.`, 'error');
      return;
    }
    const newItem = {
      id: `atk-${Date.now()}`,
      item_code: rawCode,
      item_name: rawName,
      unit,
      purchase_unit: pUnit,
      conversion_qty: convQty,
      warehouse_capacity: warehouseCapacity,
      min_purchase_qty: 1,
      opening_stock: 0,
      current_stock: 0,
      min_stock: 2,
      is_active: true
    };
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    try {
      host.dataset.matSavedId = newItem.id;
      if (ctx.isDemoMode || !ctx.supabase) {
        state.stationeryItems = [...items, newItem];
        const nextMeta = extractMaterialMetaMap(state.stationeryItems);
        saveStoredMaterialMeta(nextMeta);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('stationery_items').insert(toSqlStationeryItemRow(newItem));
        if (error) throw error;
        state.stationeryItems = [...items, newItem];
        const nextMeta = extractMaterialMetaMap(state.stationeryItems);
        saveStoredMaterialMeta(nextMeta);
        await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
        invalidateOpsStateCache();
      }
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, `Material "${rawCode} — ${rawName}" berhasil ditambahkan.`, 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal menambahkan material.'), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Tambah Material'; }
    }
  });

  const openEditMaterialModal = item => {
    document.getElementById('ops-mat-edit-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-mat-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-mat-edit-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · EDIT</small>
            <h2 id="ops-mat-edit-title">Edit Material ATK</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-mat-edit-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Kode Material (5 Angka)</span>
            <input id="mat-edit-code" type="text" maxlength="5" class="input" value="${esc(item.item_code)}">
          </label>
          <label class="ops-field" style="grid-column:1 / -1">
            <span>Nama Item</span>
            <input id="mat-edit-name" type="text" class="input" value="${esc(item.item_name)}">
          </label>
          <label class="ops-field">
            <span>Satuan</span>
            <select id="mat-edit-unit" class="input">${buildUnitSelectOptions(item.unit)}</select>
          </label>
          <label class="ops-field">
            <span>Satuan Pembelian</span>
            <select id="mat-edit-punit" class="input">${buildUnitSelectOptions(item.purchase_unit)}</select>
          </label>
          <label class="ops-field">
            <span>Konversi (1 Sat Beli = <span id="mat-edit-conv-unit">${esc(item.unit)}</span>)</span>
            <input id="mat-edit-conv" type="number" min="1" step="1" class="input" value="${Math.max(1, Number(item.conversion_qty) || 1)}">
          </label>
          <label class="ops-field">
            <span>Kapasitas Gudang (0 = Tak Terbatas)</span>
            <input id="mat-edit-cap" type="number" min="0" step="1" class="input" value="${Math.max(0, Number(item.warehouse_capacity) || 0)}">
          </label>
        </div>

        <div id="ops-mat-edit-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-mat-edit-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-mat-edit-save">Simpan Perubahan</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-mat-edit-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-mat-edit-cancel')?.addEventListener('click', closeModal);
    modal.querySelector('#mat-edit-unit')?.addEventListener('change', e => {
      const lbl = modal.querySelector('#mat-edit-conv-unit');
      if (lbl) lbl.textContent = e.target.value || 'PCS';
    });

    const saveBtn = modal.querySelector('#ops-mat-edit-save');
    const errBox = modal.querySelector('#ops-mat-edit-err');
    saveBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      const nextCode = modal.querySelector('#mat-edit-code')?.value?.trim() || '';
      const nextName = modal.querySelector('#mat-edit-name')?.value?.trim().toUpperCase() || '';
      const nextUnit = modal.querySelector('#mat-edit-unit')?.value || 'PCS';
      const nextPUnit = modal.querySelector('#mat-edit-punit')?.value || 'PCS';
      const nextConv = Math.max(1, Number(modal.querySelector('#mat-edit-conv')?.value || 1) || 1);
      const nextCap = Math.max(0, Math.round(Number(modal.querySelector('#mat-edit-cap')?.value || 0) || 0));

      if (!/^\d{5}$/.test(nextCode)) {
        errBox.textContent = 'Kode Material harus tepat 5 angka.';
        return;
      }
      if (!nextName) {
        errBox.textContent = 'Nama Item tidak boleh kosong.';
        return;
      }
      if (items.some(it => it.id !== item.id && it.item_code === nextCode)) {
        errBox.textContent = `Kode Material ${nextCode} sudah digunakan item lain.`;
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        host.dataset.matSavedId = item.id;
        const updatedList = items.map(it => it.id === item.id ? {
          ...it,
          item_code: nextCode,
          item_name: nextName,
          unit: nextUnit,
          purchase_unit: nextPUnit,
          conversion_qty: nextConv,
          warehouse_capacity: nextCap
        } : it);
        await persistMaterialUpdate(updatedList);
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, `Material "${nextCode} — ${nextName}" berhasil diperbarui (Kapasitas Gudang: ${nextCap > 0 ? `${nextCap} ${nextUnit}` : 'Tak Terbatas'}).`, 'ok');
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Gagal menyimpan perubahan material.');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Perubahan';
      }
    });

    setTimeout(() => modal.querySelector('#mat-edit-name')?.focus(), 25);
  };

  const openEditDeptModal = dept => {
    document.getElementById('ops-dept-edit-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-dept-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-dept-edit-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · EDIT DEPARTEMEN</small>
            <h2 id="ops-dept-edit-title">Edit Departemen</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-dept-edit-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Kode Departemen (3 Angka)</span>
            <input id="dept-edit-code" type="text" maxlength="3" class="input" value="${esc(dept.dept_code)}">
          </label>
          <label class="ops-field">
            <span>Nama Departemen</span>
            <input id="dept-edit-name" type="text" class="input" value="${esc(dept.name)}">
          </label>
        </div>

        <div id="ops-dept-edit-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-dept-edit-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-dept-edit-save">Simpan Perubahan</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-dept-edit-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-dept-edit-cancel')?.addEventListener('click', closeModal);

    const saveBtn = modal.querySelector('#ops-dept-edit-save');
    const errBox = modal.querySelector('#ops-dept-edit-err');
    saveBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      const code = modal.querySelector('#dept-edit-code')?.value?.trim() || '';
      const name = modal.querySelector('#dept-edit-name')?.value?.trim().toUpperCase() || '';
      if (!/^\d{3}$/.test(code) || !name) {
        errBox.textContent = 'Kode Departemen (3 angka) dan Nama Departemen wajib valid.';
        return;
      }
      if (departments.some(d => d.id !== dept.id && (d.dept_code === code || d.name === name))) {
        errBox.textContent = 'Kode atau Nama Departemen sudah digunakan.';
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        host.dataset.deptSavedId = dept.id;
        state.stationeryDepartments = departments.map(d => d.id === dept.id ? { ...d, dept_code: code, name } : d);
        await persistDepartmentsState();
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, `Departemen "${code} — ${name}" berhasil diperbarui.`, 'ok');
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Gagal menyimpan perubahan departemen.');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Perubahan';
      }
    });

    setTimeout(() => modal.querySelector('#dept-edit-name')?.focus(), 25);
  };

  const openDeleteMaterialModal = item => {
    if (items.length <= 1) {
      showInlineBanner(host, 'Minimal harus tersisa 1 material.', 'warn');
      return;
    }
    const linkedMovements = (state.stationeryMovements || []).filter(mv => String(mv.item_id || '') === String(item.id || ''));
    document.getElementById('ops-mat-del-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-mat-del-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-mat-del-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · HAPUS</small>
            <h2 id="ops-mat-del-title">Hapus Material ATK</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-mat-del-close" aria-label="Tutup">×</button>
        </div>

        <p style="margin:12px 0 8px;color:var(--ink-2)">
          Apakah Anda yakin ingin menghapus material <b>${esc(item.item_code)} — ${esc(item.item_name)}</b> (${esc(item.unit)})?
        </p>
        ${linkedMovements.length > 0 ? `
          <div class="notice warn" style="margin:10px 0 0">
            Material ini memiliki <b>${linkedMovements.length}</b> riwayat transaksi stok. Menghapus material juga akan menghapus riwayat transaksi tersebut dari ledger ATK.
          </div>
        ` : `
          <p class="ops-muted" style="margin:0;font-size:12.5px">Stok saat ini: <b>${Number(item.current_stock || 0)}</b> ${esc(item.unit)}. Belum ada transaksi terkait.</p>
        `}

        <div id="ops-mat-del-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-mat-del-cancel">Batal</button>
          <button type="button" class="btn btn-danger" id="ops-mat-del-confirm">Hapus Material</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-mat-del-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-mat-del-cancel')?.addEventListener('click', closeModal);

    const delConfirmBtn = modal.querySelector('#ops-mat-del-confirm');
    const errBox = modal.querySelector('#ops-mat-del-err');
    delConfirmBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      delConfirmBtn.disabled = true;
      delConfirmBtn.textContent = 'Menghapus...';
      try {
        const res = removeStationeryMaterialFromDataset({
          items: state.stationeryItems,
          ledger: state.stationeryMovements,
          manualPlan: state.stationeryPlanManual,
          materialId: item.id
        });
        state.stationeryItems = res.items;
        state.stationeryMovements = res.ledger;
        state.stationeryPlanManual = res.manualPlan;
        const nextMeta = extractMaterialMetaMap(state.stationeryItems);
        saveStoredMaterialMeta(nextMeta);
        if (res.hadManualEntry) {
          saveStoredPlanManual(state.stationeryPlanManual);
        }

        if (ctx.isDemoMode || !ctx.supabase) {
          saveDemoOpsState(state);
        } else {
          if (res.removedMovementCount > 0) {
            const { error: mvErr } = await ctx.supabase
              .from('stationery_movements')
              .delete()
              .eq('item_id', item.id);
            if (mvErr) throw mvErr;
          }
          const { error: itemErr } = await ctx.supabase
            .from('stationery_items')
            .delete()
            .eq('id', item.id);
          if (itemErr) throw itemErr;
          const settingsBatch = [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }];
          if (res.hadManualEntry) {
            settingsBatch.push({ key: STATIONERY_PLAN_MANUAL_KEY, value: state.stationeryPlanManual });
          }
          const { error: metaErr } = await savePortalSettingsBatch(ctx.supabase, settingsBatch);
          if (metaErr) throw metaErr;
          invalidateOpsStateCache();
        }

        if (host.dataset.matSavedId === item.id) {
          host.dataset.matSavedId = '';
        }
        if (matPageSize !== 'all') {
          const remainingFilteredCount = Math.max(0, filteredItems.length - 1);
          const maxPage = Math.max(1, Math.ceil(remainingFilteredCount / matPageSize));
          if (matPage > maxPage) {
            host.dataset.matPage = String(maxPage);
          }
        }
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(
          host,
          res.removedMovementCount > 0
            ? `Material "${item.item_code} — ${item.item_name}" beserta ${res.removedMovementCount} transaksi terkait berhasil dihapus.`
            : `Material "${item.item_code} — ${item.item_name}" berhasil dihapus.`,
          'ok'
        );
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Gagal menghapus material.');
        delConfirmBtn.disabled = false;
        delConfirmBtn.textContent = 'Hapus Material';
      }
    });

    setTimeout(() => modal.querySelector('#ops-mat-del-cancel')?.focus(), 25);
  };

  // Single delegated click listener for Daftar Material
  host.querySelector('#mat-tbody')?.addEventListener('click', e => {
    const editBtn = e.target.closest('.mat-edit-btn');
    if (editBtn) {
      const item = items.find(it => it.id === editBtn.dataset.id);
      if (item) openEditMaterialModal(item);
      return;
    }
    const delBtn = e.target.closest('.mat-del-btn');
    if (delBtn) {
      const item = items.find(it => it.id === delBtn.dataset.id);
      if (item) openDeleteMaterialModal(item);
    }
  });

  host.querySelector('#dept-add-save')?.addEventListener('click', async () => {
    const btn = host.querySelector('#dept-add-save');
    const code = host.querySelector('#dept-add-code')?.value?.trim() || nextDeptCode;
    const name = host.querySelector('#dept-add-name')?.value?.trim().toUpperCase() || '';
    if (!/^\d{3}$/.test(code)) {
      showInlineBanner(host, 'Kode Departemen harus tepat 3 angka.', 'error');
      return;
    }
    if (!name) {
      showInlineBanner(host, 'Nama Departemen wajib diisi.', 'error');
      return;
    }
    if (departments.some(d => d.dept_code === code || d.name === name)) {
      showInlineBanner(host, 'Kode atau Nama Departemen sudah terdaftar.', 'error');
      return;
    }
    const newDept = { id: `dept-${code}`, dept_code: code, name };
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    try {
      host.dataset.deptSavedId = newDept.id;
      state.stationeryDepartments = [...departments, newDept];
      await persistDepartmentsState();
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, `Departemen "${code} — ${name}" berhasil ditambahkan.`, 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal menambahkan departemen.'), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Tambah Departemen'; }
    }
  });

  // Single delegated click listener for Daftar Departemen
  host.querySelector('#dept-tbody')?.addEventListener('click', async e => {
    const editBtn = e.target.closest('.dept-edit-btn');
    if (editBtn) {
      const dept = departments.find(d => d.id === editBtn.dataset.id);
      if (dept) openEditDeptModal(dept);
      return;
    }
    const delBtn = e.target.closest('.dept-row-del');
    if (delBtn) {
      const id = delBtn.dataset.id;
      if (departments.length <= 1) {
        showInlineBanner(host, 'Minimal harus tersisa 1 departemen.', 'warn');
        return;
      }
      try {
        state.stationeryDepartments = departments.filter(d => d.id !== id);
        await persistDepartmentsState();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, 'Departemen berhasil dihapus.', 'ok');
      } catch (err) {
        showInlineBanner(host, formatAppError(err, 'Gagal menghapus departemen.'), 'error');
      }
    }
  });
}

// ============================================================================
// 6B. DASHBOARD SUMMARY HELPER & VEHICLE REPORTS
// ============================================================================
export async function getDashboardModuleSummary(ctx) {
  const state = await loadOpsState(ctx);
  const currentMonthKey = getLocalCurrentMonthKey();
  const currentHalfPeriod = getCurrentDriverHalfPeriod();
  const allEmployees = getAllKnownEmployees(ctx);
  const staffEmployees = getStaffEmployeesList(ctx, state.settings, 'ALL', false);
  const computedStaff = processStaffAttendancePeriod({
    periodKey: currentMonthKey,
    employees: staffEmployees,
    rawEvents: state.rawEvents,
    calendarDays: state.calendarDays,
    holidaySchedules: state.conditionalHolidays,
    leaveBalances: state.cutiBalances,
    existingReviews: state.staffReviews,
    mealOverrides: state.staffMealOverrides || [],
    settings: state.settings
  });
  const staffFocusDate = resolveDefaultStaffFocusDate({
    windowDates: computedStaff.window.dates,
    dayMeta: computedStaff.window.dayMeta,
    rawEvents: state.rawEvents
  });
  const staffPendingSelectedDate = countPendingStaffForSelectedDate({
    summaries: computedStaff.summaries,
    focusDate: staffFocusDate
  });

  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const recDrivers = reconcileDriverSchedulesAndAttendance({
    monthKey: currentMonthKey,
    halfPeriod: currentHalfPeriod,
    drivers: eligibleDrivers,
    schedules: state.driverSchedules,
    rawEvents: state.rawEvents,
    reconciliations: state.driverReconciliations || [],
    calendarDays: state.calendarDays,
    settings: state.settings
  });

  const vehicleUnits = new Set(
    (state.driverSchedules || [])
      .map(s => String(s.vehicle_no || '').trim())
      .filter(Boolean)
  );

  const atkPlan = buildPurchasePlanSuggestions({
    items: state.stationeryItems,
    ledger: state.stationeryMovements,
    purchasePeriod: state.settings.stationery.purchaseHorizon || '1w',
    settings: state.settings
  });
  const atkNeedBuyCount = atkPlan.rows.filter(r => r.deficit > 0).length;

  return {
    staffCount: staffEmployees.length,
    staffPendingSelectedDate,
    staffFocusDate,
    driverCount: eligibleDrivers.length,
    driverAnomalyCount: recDrivers.anomalies.length,
    vehicleCount: vehicleUnits.size,
    vehicleScheduleCount: (state.driverSchedules || []).length,
    atkItemCount: (state.stationeryItems || []).length,
    atkNeedBuyCount,
    atkDraftCount: (state.stationeryPrDrafts || []).length
  };
}

export async function renderVehicleReportsView(host, ctx) {
  const state = await loadOpsState(ctx);
  const schedules = state.driverSchedules || [];
  const deptCounts = new Map();
  schedules.forEach(s => {
    const sec = String(s.section || 'Support').toUpperCase();
    deptCounts.set(sec, (deptCounts.get(sec) || 0) + 1);
  });

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Vehicle Reports</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-veh-xlsx">Export Excel</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid ops-kpi-4">
        <div class="card kpi-card"><div class="kpi-label">Total Perjalanan Operasional</div><div class="kpi-val">${schedules.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Support Trips</div><div class="kpi-val">${deptCounts.get('SUPPORT') || 0}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Indoor / Outdoor Trips</div><div class="kpi-val">${(deptCounts.get('INDOOR') || 0) + (deptCounts.get('OUTDOOR') || 0)}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Radin Trips</div><div class="kpi-val">${deptCounts.get('RADIN') || 0}</div></div>
      </div>

      <div class="card ops-card">
        <h3>Riwayat Penggunaan Armada &amp; Penugasan Driver</h3>
        <div class="table-wrap" style="margin-top:10px">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Departemen</th>
                <th>Driver</th>
                <th>No. Polisi / Catatan</th>
                <th>Kegiatan</th>
              </tr>
            </thead>
            <tbody>
              ${schedules.length ? schedules.map(s => `
                <tr>
                  <td class="nowrap" data-sort-value="${esc(s.work_date || '')}"><b>${esc(s.work_date)}</b></td>
                  <td><span class="pill">${esc(String(s.section || 'Support').toUpperCase())}</span></td>
                  <td><b>${esc(s.driver_name)}</b> <small><code>${esc(s.employee_no)}</code></small></td>
                  <td>${esc(s.vehicle_no || s.notes || '-')}</td>
                  <td>${esc(s.destination || normalizeScheduleActivities(s).map(a => a.activity).filter(Boolean).join(' + ') || '-')}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" class="empty">Belum ada data perjalanan kendaraan tercatat.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  host.querySelector('#ops-veh-xlsx')?.addEventListener('click', async () => {
    const aoa = [
      ['Tanggal', 'Departemen', 'Driver', 'NIK', 'No. Polisi / Catatan', 'Kegiatan'],
      ...schedules.map(s => [
        s.work_date,
        String(s.section || 'Support').toUpperCase(),
        s.driver_name,
        s.employee_no,
        s.vehicle_no || s.notes || '',
        s.destination || ''
      ])
    ];
    await exportSheetXlsx('Vehicle_Operations_Report.xlsx', 'Vehicle Report', aoa);
  });
}

// ============================================================================
// 7. SYSTEM SETTINGS -> OPERATIONS & FORMULAS (GROUPED TABS, SCHEDULES, DRIVER RULES, SIGNATORIES)
// ============================================================================
export async function renderOpsSettingsView(host, ctx) {
  const state = await loadOpsState(ctx);
  const s = state.settings;
  const ws = s.attendance.workSchedules;
  const sig = s.driver.signatories;
  const employees = getAllKnownEmployees(ctx).sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
  const activeTab = host.dataset.opsSetTab || 'schedules';

  const empOptions = (selectedNik = '') => {
    const normSel = compactNik(selectedNik);
    return `<option value="">-- Pilih dari Employee Directory --</option>` + employees.map(e =>
      `<option value="${esc(e.employee_no)}" data-name="${esc(e.full_name)}" data-pos="${esc(e.position || '')}" title="${esc(formatCompanyEntityName(e.company_entity || ''))}" ${compactNik(e.employee_no) === normSel ? 'selected' : ''}>${esc(e.full_name)} (${esc(e.employee_no)} · ${esc(normalizeCompanyEntity(e.company_entity || ''))} · ${esc(e.home_base || 'PASURUAN')})</option>`
    ).join('');
  };

  const renderSigSelector = (prefix, roleLabel, nikVal, nameVal, titleVal) => `
    <div class="ops-sig-editor-box">
      <label class="ops-field"><span>Label Kolom</span><input type="text" class="input" id="${prefix}-label" value="${esc(roleLabel)}"></label>
      <label class="ops-field"><span>Pilih Karyawan (Directory)</span>
        <select class="input ops-sig-emp-pick" data-target-prefix="${prefix}">
          ${empOptions(nikVal)}
        </select>
      </label>
      <label class="ops-field"><span>Nama Penandatangan</span><input type="text" class="input" id="${prefix}-name" value="${esc(nameVal)}"></label>
      <label class="ops-field"><span>Jabatan Cetak</span><input type="text" class="input" id="${prefix}-title" value="${esc(titleVal)}"></label>
      <input type="hidden" id="${prefix}-nik" value="${esc(nikVal)}">
    </div>
  `;

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>System &amp; Settings — Operations, Formulas &amp; Workflows</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary" id="ops-set-reset">Reset Default</button>
            <button type="button" class="btn btn-primary" id="ops-set-save">Simpan Konfigurasi</button>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:12px">
          <button type="button" class="tab-btn ${activeTab === 'schedules' ? 'active' : ''}" data-tab="schedules">Jadwal Kerja &amp; Staff</button>
          <button type="button" class="tab-btn ${activeTab === 'driver' ? 'active' : ''}" data-tab="driver">Driver &amp; Tarif Lembur</button>
          <button type="button" class="tab-btn ${activeTab === 'signatories' ? 'active' : ''}" data-tab="signatories">Penandatangan Laporan</button>
          <button type="button" class="tab-btn ${activeTab === 'cuti' ? 'active' : ''}" data-tab="cuti">Cuti Policy</button>
          <button type="button" class="tab-btn ${activeTab === 'stationery' ? 'active' : ''}" data-tab="stationery">Stationery &amp; Departemen</button>
        </div>
      </div>

      <!-- TAB 1: JADWAL KERJA & STAFF -->
      <div class="ops-stack ${activeTab === 'schedules' ? '' : 'hidden'}" data-panel="schedules">
        <div class="card ops-card">
          <h3>Jadwal Kerja Standar Staff — PT. Mitra Binamandiri Makmur</h3>
          <div class="ops-schedule-blocks" style="margin-top:12px">
            <div class="ops-subbox">
              <h4>1. Home Base Pasuruan</h4>
              <div class="ops-form-grid">
                <label class="ops-field"><span>Senin – Jumat Masuk</span><input id="ws-pas-wd-s" type="time" class="input" value="${esc(ws.pasuruan.weekdayStart)}"></label>
                <label class="ops-field"><span>Senin – Jumat Pulang</span><input id="ws-pas-wd-e" type="time" class="input" value="${esc(ws.pasuruan.weekdayEnd)}"></label>
                <label class="ops-field"><span>Sabtu Masuk</span><input id="ws-pas-sat-s" type="time" class="input" value="${esc(ws.pasuruan.saturdayStart)}"></label>
                <label class="ops-field"><span>Sabtu Pulang</span><input id="ws-pas-sat-e" type="time" class="input" value="${esc(ws.pasuruan.saturdayEnd)}"></label>
              </div>
            </div>
            <div class="ops-subbox">
              <h4>2. Home Base Surabaya &amp; Jakarta</h4>
              <div class="ops-form-grid">
                <label class="ops-field"><span>Senin – Jumat Masuk</span><input id="ws-sby-wd-s" type="time" class="input" value="${esc(ws.surabayaJakarta.weekdayStart)}"></label>
                <label class="ops-field"><span>Senin – Jumat Pulang</span><input id="ws-sby-wd-e" type="time" class="input" value="${esc(ws.surabayaJakarta.weekdayEnd)}"></label>
                <label class="ops-field"><span>Sabtu Masuk</span><input id="ws-sby-sat-s" type="time" class="input" value="${esc(ws.surabayaJakarta.saturdayStart)}"></label>
                <label class="ops-field"><span>Sabtu Pulang</span><input id="ws-sby-sat-e" type="time" class="input" value="${esc(ws.surabayaJakarta.saturdayEnd)}"></label>
              </div>
            </div>
          </div>
          <div class="ops-flash-banner ops-flash-info" style="margin-top:12px;margin-bottom:0">
            <b>PT. Radin Mitra Lestari (Status Hold):</b> ${esc(ws.radinPolicy.notes)}
          </div>
        </div>

        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>3. Home Base Kiln Dry — Jadwal Khusus Per Personil (Jabatan MMD)</h3>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="ws-kiln-add">+ Tambah Personil Kiln Dry</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Karyawan (MMD)</th><th>Sen–Jum Masuk</th><th>Sen–Jum Pulang</th><th>Sabtu Masuk</th><th>Sabtu Pulang</th><th>Catatan</th><th>Aksi</th></tr></thead>
              <tbody id="ws-kiln-tbody">
                ${ws.kilnDryPersonnel.map((k, idx) => `
                  <tr class="ws-kiln-row" data-idx="${idx}">
                    <td>
                      <select class="input ws-kiln-emp">${empOptions(k.employee_no)}</select>
                    </td>
                    <td><input type="time" class="input ws-kiln-wds" value="${esc(k.weekdayStart)}"></td>
                    <td><input type="time" class="input ws-kiln-wde" value="${esc(k.weekdayEnd)}"></td>
                    <td><input type="time" class="input ws-kiln-ss" value="${esc(k.saturdayStart)}"></td>
                    <td><input type="time" class="input ws-kiln-se" value="${esc(k.saturdayEnd)}"></td>
                    <td><input type="text" class="input ws-kiln-note" value="${esc(k.notes || '')}"></td>
                    <td><button type="button" class="btn btn-sm btn-secondary ws-kiln-del">Hapus</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>4. Pengecualian Jadwal Manual Per Karyawan</h3>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="ws-exc-add">+ Tambah Pengecualian Manual</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Karyawan</th><th>Label Home Base</th><th>Sen–Jum Masuk</th><th>Sen–Jum Pulang</th><th>Sabtu Masuk</th><th>Sabtu Pulang</th><th>Alasan Pengecualian</th><th>Aksi</th></tr></thead>
              <tbody id="ws-exc-tbody">
                ${ws.manualExceptions.length ? ws.manualExceptions.map(ex => `
                  <tr class="ws-exc-row">
                    <td><select class="input ws-exc-emp">${empOptions(ex.employee_no)}</select></td>
                    <td><input type="text" class="input ws-exc-hb" value="${esc(ex.homeBase || 'Pengecualian Manual')}"></td>
                    <td><input type="time" class="input ws-exc-wds" value="${esc(ex.weekdayStart)}"></td>
                    <td><input type="time" class="input ws-exc-wde" value="${esc(ex.weekdayEnd)}"></td>
                    <td><input type="time" class="input ws-exc-ss" value="${esc(ex.saturdayStart)}"></td>
                    <td><input type="time" class="input ws-exc-se" value="${esc(ex.saturdayEnd)}"></td>
                    <td><input type="text" class="input ws-exc-reason" value="${esc(ex.reason || '')}" placeholder="Alasan khusus"></td>
                    <td><button type="button" class="btn btn-sm btn-secondary ws-exc-del">Hapus</button></td>
                  </tr>
                `).join('') : '<tr class="ws-exc-empty"><td colspan="8" class="empty">Belum ada pengecualian manual jadwal staff. Klik "+ Tambah Pengecualian Manual".</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card ops-card">
          <h3>5. Ambang Terlambat, Pulang Awal, Uang Makan &amp; Parameter Staff</h3>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Batas Terlambat (&ge; N mnt dr masuk)</span><input id="set-att-late-min" type="number" class="input" value="${s.attendance.lateThresholdMinutes}"></label>
            <label class="ops-field"><span>Batas Pulang Awal PA (&ge; N mnt sblm pulang)</span><input id="set-att-early-min" type="number" class="input" value="${s.attendance.earlyLeaveThresholdMinutes}"></label>
            <label class="ops-field"><span>Prioritas Jika T &amp; PA Bersamaan</span>
              <select id="set-att-late-pa-prio" class="input">
                <option value="T" ${s.attendance.lateAndEarlyPriority === 'T' ? 'selected' : ''}>Terlambat (T) Didahulukan</option>
                <option value="PA" ${s.attendance.lateAndEarlyPriority === 'PA' ? 'selected' : ''}>Pulang Awal (PA) Didahulukan</option>
              </select>
            </label>
            <label class="ops-field"><span>Batas Hangus Uang Makan (&ge; N mnt)</span><input id="set-att-meal-min" type="number" class="input" value="${s.attendance.mealThresholdMinutes}"></label>
            <label class="ops-field"><span>Tarif Uang Makan Sen–Jum (Rp)</span><input id="set-att-meal-amt" type="number" class="input" value="${s.attendance.mealAllowanceAmount}"></label>
            <label class="ops-field"><span>Jam Min Pulang Sen–Jum Dapat Makan</span><input id="set-att-early-meal-cut" type="time" class="input" value="${esc(s.attendance.earlyLeaveMealCutoffTime || '15:00')}"></label>
            <label class="ops-field"><span>Jam Min Pulang Sabtu Dapat Makan</span><input id="set-att-sat-meal-cut" type="time" class="input" value="${esc(s.attendance.saturdayMealCutoffTime || '15:00')}"></label>
            <label class="ops-field"><span>Tarif Uang Makan Sabtu (Rp)</span><input id="set-att-sat-meal-amt" type="number" class="input" value="${s.attendance.saturdayMealAllowanceAmount ?? 7500}"></label>
            <label class="ops-field"><span>Tarif Uang Makan Hari Libur (Rp)</span><input id="set-att-hol-meal-amt" type="number" class="input" value="${s.attendance.holidayMealAmount ?? 10000}"></label>
            <label class="ops-field"><span>Min Jam OT Ekstra Meal (jam)</span><input id="set-att-em-min-hrs" type="number" step="0.5" min="0.5" max="12" class="input" value="${s.attendance.ekstraMealMinHours ?? 2}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-1 (Rp)</span><input id="set-att-em-1" type="number" class="input" value="${s.attendance.ekstraMealFirst2hAmount ?? 6000}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-2 (Rp)</span><input id="set-att-em-2" type="number" class="input" value="${s.attendance.ekstraMealSecond2hAmount ?? 8000}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-3+ (Rp)</span><input id="set-att-em-3" type="number" class="input" value="${s.attendance.ekstraMealNext2hAmount ?? 10000}"></label>
            <label class="ops-field"><span>Hari Mulai Periode Uang Makan</span>
              <select id="set-att-meal-start" class="input">
                <option value="5" ${Number(s.attendance.mealPeriodStartDay) === 5 ? 'selected' : ''}>Jumat (Jumat s/d Kamis)</option>
                <option value="1" ${Number(s.attendance.mealPeriodStartDay) === 1 ? 'selected' : ''}>Senin (Senin s/d Minggu)</option>
                <option value="6" ${Number(s.attendance.mealPeriodStartDay) === 6 ? 'selected' : ''}>Sabtu</option>
                <option value="0" ${Number(s.attendance.mealPeriodStartDay) === 0 ? 'selected' : ''}>Minggu</option>
              </select>
            </label>
            <label class="ops-field"><span>Panjang Siklus Uang Makan (hari)</span><input id="set-att-meal-len" type="number" min="1" max="14" class="input" value="${s.attendance.mealPeriodLengthDays}"></label>
            <label class="ops-field"><span>Batas Tepat Waktu Mitra</span><input id="set-att-mitra-late" type="text" class="input" value="${esc(addMinutesToScheduleCutoff(ws.pasuruan.weekdayStart, s.attendance.lateThresholdMinutes))}"></label>
            <label class="ops-field"><span>Batas Tepat Waktu Radin (HH:MM:SS)</span><input id="set-att-radin-late" type="text" class="input" value="${esc(s.attendance.radinLateCutoffTime)}"></label>
            <label class="ops-field"><span>Hari Mulai Cutoff Payroll Staff</span><input id="set-att-start" type="number" class="input" value="${s.attendance.cutoffStartDay}"></label>
            <label class="ops-field"><span>Hari Akhir Cutoff Payroll Staff</span><input id="set-att-end" type="number" class="input" value="${s.attendance.cutoffEndDay}"></label>
            <label class="ops-field"><span>Basis Hari Kerja</span><input id="set-att-basis" type="number" class="input" value="${s.attendance.workingDaysBasis}"></label>
            <label class="ops-field"><span>Batas Maks Hari Dibayar</span><input id="set-att-cap" type="number" class="input" value="${s.attendance.maxPaidDaysCap}"></label>
            <label class="ops-field"><span>Bobot Potongan Terlambat (T)</span><input id="set-att-tweight" type="number" step="0.05" class="input" value="${s.attendance.latePenaltyWeight}"></label>
            <label class="ops-field"><span>Kredit Masuk Hari Libur</span><input id="set-att-hweight" type="number" step="0.05" class="input" value="${s.attendance.holidayCreditWeight}"></label>
            <label class="ops-field"><span>Ambang SP (Rasio Ketidakhadiran)</span><input id="set-att-warn" type="number" step="0.01" class="input" value="${s.attendance.warningAbsenceThreshold}"></label>
            <label class="ops-field"><span>Default Hari Tanpa Tap</span>
              <select id="set-att-nopunch" class="input">
                <option value="PERLU_PEMERIKSAAN_HR" ${s.attendance.autoMarkNoPunchAs === 'PERLU_PEMERIKSAAN_HR' ? 'selected' : ''}>Perlu Penyesuaian HR</option>
                <option value="A" ${s.attendance.autoMarkNoPunchAs === 'A' ? 'selected' : ''}>Mangkir (A) Otomatis</option>
                <option value="L" ${s.attendance.autoMarkNoPunchAs === 'L' ? 'selected' : ''}>Libur (L) Otomatis</option>
              </select>
            </label>
            <label class="ops-check"><input id="set-att-meal-enabled" type="checkbox" ${s.attendance.mealAllowanceEnabled !== false ? 'checked' : ''}> <span>Aktifkan Uang Makan Reguler</span></label>
            <label class="ops-check"><input id="set-att-early-meal-enabled" type="checkbox" ${s.attendance.earlyLeaveMealForfeitEnabled !== false ? 'checked' : ''}> <span>Sen–Jum pulang &lt; batas jam hanguskan uang makan</span></label>
            <label class="ops-check"><input id="set-att-sat-meal-enabled" type="checkbox" ${s.attendance.saturdayMealEnabled !== false ? 'checked' : ''}> <span>Aktifkan Uang Makan Hari Sabtu</span></label>
            <label class="ops-check"><input id="set-att-sat-meal-req-cut" type="checkbox" ${s.attendance.saturdayMealRequireCutoff !== false ? 'checked' : ''}> <span>Sabtu wajib pulang &ge; jam batas</span></label>
            <label class="ops-check"><input id="set-att-hol-meal-enabled" type="checkbox" ${s.attendance.holidayMealEnabled ? 'checked' : ''}> <span>Dapat Uang Makan saat masuk Hari Libur</span></label>
            <label class="ops-check"><input id="set-att-meal-req-out" type="checkbox" ${s.attendance.mealRequireCheckout ? 'checked' : ''}> <span>Wajib memiliki tap pulang untuk Uang Makan</span></label>
            <label class="ops-check"><input id="set-att-em-enabled" type="checkbox" ${s.attendance.ekstraMealEnabled !== false ? 'checked' : ''}> <span>Aktifkan Ekstra Meal Lembur (OT)</span></label>
            <label class="ops-check"><input id="set-att-exempt-drv" type="checkbox" ${s.attendance.exemptDriverLateFlag ? 'checked' : ''}> <span>Kecualikan Driver dari flag Terlambat (T)</span></label>
            <label class="ops-check"><input id="set-att-lock-rev" type="checkbox" ${s.attendance.preserveConfirmedReviews ? 'checked' : ''}> <span>Kunci penyesuaian HR terkonfirmasi</span></label>
            <label class="ops-check"><input id="set-att-meal-manual-h" type="checkbox" ${s.attendance.mealAutoOnManualHadir ? 'checked' : ''}> <span>Otomatis Uang Makan saat manual H tanpa tap</span></label>
            <label class="ops-check"><input id="set-att-rep-inc-h" type="checkbox" ${s.attendance.includeHInReportTotals ? 'checked' : ''}> <span>Tampilkan kolom Total H pada Report Absensi</span></label>
          </div>
          <div class="ops-subbox" style="margin-top:12px">
            <div class="ops-head" style="margin-bottom:8px">
              <div>
                <h4>Pengecualian Uang Makan Per Karyawan (Nominal Khusus / Tidak Dapat)</h4>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="meal-exc-add">+ Tambah Pengecualian</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Karyawan</th>
                    <th>Aturan Khusus</th>
                    <th>Nominal Sen–Jum (Rp)</th>
                    <th>Nominal Sabtu (Rp)</th>
                    <th>Ekstra Meal OT</th>
                    <th>Alasan / Catatan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="meal-exc-tbody">
                  ${(s.attendance.mealExceptions || []).length ? (s.attendance.mealExceptions || []).map(mex => `
                    <tr class="meal-exc-row">
                      <td><select class="input meal-exc-emp">${empOptions(mex.employee_no)}</select></td>
                      <td>
                        <select class="input meal-exc-mode">
                          <option value="none" ${mex.mode !== 'custom_amount' ? 'selected' : ''}>Tidak Dapat (Rp 0)</option>
                          <option value="custom_amount" ${mex.mode === 'custom_amount' ? 'selected' : ''}>Nominal Khusus</option>
                        </select>
                      </td>
                      <td><input type="number" min="0" class="input meal-exc-wd" value="${mex.mode === 'custom_amount' ? (mex.weekdayAmount ?? 0) : 0}" ${mex.mode !== 'custom_amount' ? 'disabled' : ''}></td>
                      <td><input type="number" min="0" class="input meal-exc-sat" value="${mex.mode === 'custom_amount' ? (mex.saturdayAmount ?? 0) : 0}" ${mex.mode !== 'custom_amount' ? 'disabled' : ''}></td>
                      <td>
                        <label class="ops-check" style="margin:0;white-space:nowrap">
                          <input type="checkbox" class="meal-exc-ekstra" ${mex.includeEkstraMeal ? 'checked' : ''}>
                          <span>Tetap dapat OT</span>
                        </label>
                      </td>
                      <td><input type="text" class="input meal-exc-reason" value="${esc(mex.reason || '')}" placeholder="Contoh: Tunjangan makan bulanan"></td>
                      <td><button type="button" class="btn btn-sm btn-secondary meal-exc-del">Hapus</button></td>
                    </tr>
                  `).join('') : '<tr class="meal-exc-empty"><td colspan="7" class="empty">Belum ada pengecualian uang makan per karyawan. Klik "+ Tambah Pengecualian".</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
          <div class="ops-subbox" style="margin-top:12px">
            <h4>Kamus Kode Kehadiran Staff (9 Kode Standar)</h4>
            <div class="ops-form-grid" style="margin-top:10px">
              ${STAFF_ATTENDANCE_CODE_ORDER.map(c => `
                <label class="ops-field"><span>Kode <code>${c}</code></span><input id="set-att-cb-${c}" type="text" class="input" value="${esc(s.attendance.codebook?.[c] || DEFAULT_STAFF_CODEBOOK[c])}"></label>
              `).join('')}
            </div>
          </div>
          <div class="ops-subbox" style="margin-top:12px">
            <h4>Adjust Manual Uang Makan (Case Tertentu)</h4>
            <div class="ops-form-grid" style="margin-top:8px">
              <label class="ops-field"><span>Karyawan</span><select id="meal-ov-emp" class="input">${empOptions('')}</select></label>
              <label class="ops-field"><span>Tanggal</span><input id="meal-ov-date" type="date" class="input" value="${esc(getLocalTodayIso())}"></label>
              <label class="ops-field"><span>Status Uang Makan</span>
                <select id="meal-ov-eligible" class="input">
                  <option value="true">Berikan Uang Makan (Override Ya)</option>
                  <option value="false">Cabut Uang Makan (Override Tidak)</option>
                </select>
              </label>
              <label class="ops-field"><span>Alasan Manual</span><input id="meal-ov-reason" type="text" class="input" placeholder="Tugas luar pagi / Finger error"></label>
              <div class="ops-field ops-field-end"><button type="button" class="btn btn-sm btn-secondary" id="meal-ov-add">Simpan Adjust Uang Makan</button></div>
            </div>
            ${state.staffMealOverrides?.length ? `
              <div class="table-wrap" style="margin-top:8px">
                <table>
                  <thead><tr><th>Tanggal</th><th>NIK</th><th>Nama</th><th>Status</th><th>Alasan</th><th>Aksi</th></tr></thead>
                  <tbody>
                    ${state.staffMealOverrides.map(m => `
                      <tr>
                        <td data-sort-value="${esc(m.work_date || '')}">${esc(m.work_date)}</td>
                        <td><code>${esc(m.employee_no)}</code></td>
                        <td>${esc(m.employee_name)}</td>
                        <td>${m.eligible ? '<span class="pill green">Dapat Uang Makan</span>' : '<span class="pill danger">Tidak Dapat</span>'}</td>
                        <td>${esc(m.reason || '-')}</td>
                        <td><button type="button" class="btn btn-sm btn-secondary meal-ov-del" data-id="${esc(m.id)}">Hapus</button></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- TAB 2: DRIVER & TARIF LEMBUR -->
      <div class="ops-stack ${activeTab === 'driver' ? '' : 'hidden'}" data-panel="driver">
        <div class="card ops-card">
          <h3>Aturan Driver, Jam Normal, Lembur &amp; Potongan BPJS</h3>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Filter Jabatan Driver</span><input id="set-drv-pos" type="text" class="input" value="${esc(s.driver.requiredPositionKeyword)}"></label>
            <label class="ops-field"><span>Daftar Nama Dikecualikan (pisah koma)</span><input id="set-drv-excl" type="text" class="input" value="${esc(s.driver.excludedDriverNames.join(', '))}"></label>
            <label class="ops-field"><span>Jam Normal Senin–Jumat</span><input id="set-drv-wd-norm" type="number" class="input" value="${s.driver.weekdayNormalHours}"></label>
            <label class="ops-field"><span>Jam Normal Sabtu</span><input id="set-drv-sat-norm" type="number" class="input" value="${s.driver.saturdayNormalHours}"></label>
            <label class="ops-field"><span>Upah Bulanan Dasar (Rp)</span><input id="set-drv-monthly" type="number" class="input" value="${s.driver.defaultMonthlyWage}"></label>
            <label class="ops-field"><span>Pembagi Hari Kerja</span><input id="set-drv-div" type="number" class="input" value="${s.driver.workingDayDivisor}"></label>
            <label class="ops-field"><span>Upah Harian (=147.000)</span><input id="set-drv-daily" type="number" class="input" value="${s.driver.defaultDailyWage}"></label>
            <label class="ops-field"><span>Potongan BPJS (Rp)</span><input id="set-drv-bpjs" type="number" class="input" value="${s.driver.bpjsDefaultAmount}"></label>
            <label class="ops-field"><span>Aturan Periode Potongan BPJS</span>
              <select id="set-drv-bpjs-rule" class="input">
                <option value="period2_only" ${s.driver.bpjsPeriodRule === 'period2_only' ? 'selected' : ''}>Periode 16 – Akhir Bulan Saja</option>
                <option value="always" ${s.driver.bpjsPeriodRule === 'always' ? 'selected' : ''}>Semua Periode (P1 &amp; P2)</option>
                <option value="none" ${s.driver.bpjsPeriodRule === 'none' ? 'selected' : ''}>Tidak Dipotong</option>
              </select>
            </label>
            <label class="ops-field"><span>Potong Istirahat jika OT &gt; (jam)</span><input id="set-drv-brk-thr" type="number" step="0.5" class="input" value="${s.driver.overtimeBreakThresholdHours}"></label>
            <label class="ops-field"><span>Durasi Potongan Istirahat (jam)</span><input id="set-drv-brk-ded" type="number" step="0.5" class="input" value="${s.driver.overtimeBreakDeductionHours}"></label>
            <label class="ops-field"><span>Lokasi Cetak Laporan</span><input id="set-drv-loc" type="text" class="input" value="${esc(s.driver.reportLocationLabel)}"></label>
            <label class="ops-field"><span>Warna Stabilo Label Section (Summary/Indoor/dll)</span><input id="set-drv-sec-hl" type="color" class="input" value="${esc(s.driver.sectionHighlightColor || '#ffff00')}" style="padding:3px 6px;height:38px"></label>
            <label class="ops-field"><span>Ekstra / 0.5j OT Hari Biasa (&gt;15j)</span><input id="set-drv-wk-ext" type="number" class="input" value="${s.driver.extraWeekdayHalfHourIncrement}"></label>
            <label class="ops-field"><span>Ekstra / 0.5j OT Hari Besar (&gt;12j)</span><input id="set-drv-hol-ext" type="number" class="input" value="${s.driver.extraHolidayHalfHourIncrement}"></label>
            <label class="ops-check"><input id="set-drv-confirmed" type="checkbox" ${s.driver.payrollRulesConfirmed ? 'checked' : ''}> <span>Aturan Payroll Driver Aktif</span></label>
          </div>
        </div>

        <div class="ops-schedule-blocks">
          <div class="card ops-card">
            <div class="ops-head">
              <h3>Tabel Tarif Lembur Hari Biasa (Senin–Sabtu)</h3>
              <button type="button" class="btn btn-sm btn-secondary" id="drv-wk-tariff-add">+ Baris</button>
            </div>
            <div class="table-wrap" style="max-height:360px">
              <table>
                <thead><tr><th>Jam Ke</th><th>Nominal (Rp)</th><th>Aksi</th></tr></thead>
                <tbody id="drv-wk-tariff-tbody">
                  ${s.driver.weekdayOvertimeTariff.map(r => `
                    <tr class="drv-wk-row">
                      <td><input type="number" step="0.5" class="input drv-t-hr" value="${r.hours}"></td>
                      <td><input type="number" class="input drv-t-amt" value="${r.amount}"></td>
                      <td><button type="button" class="btn btn-sm btn-secondary drv-t-del">Hapus</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card ops-card">
            <div class="ops-head">
              <h3>Tabel Tarif Lembur Hari Minggu / Besar</h3>
              <button type="button" class="btn btn-sm btn-secondary" id="drv-hol-tariff-add">+ Baris</button>
            </div>
            <div class="table-wrap" style="max-height:360px">
              <table>
                <thead><tr><th>Jam Ke</th><th>Nominal (Rp)</th><th>Aksi</th></tr></thead>
                <tbody id="drv-hol-tariff-tbody">
                  ${s.driver.holidayOvertimeTariff.map(r => `
                    <tr class="drv-hol-row">
                      <td><input type="number" step="0.5" class="input drv-t-hr" value="${r.hours}"></td>
                      <td><input type="number" class="input drv-t-amt" value="${r.amount}"></td>
                      <td><button type="button" class="btn btn-sm btn-secondary drv-t-del">Hapus</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 3: PENANDATANGAN LAPORAN -->
      <div class="ops-stack ${activeTab === 'signatories' ? '' : 'hidden'}" data-panel="signatories">
        <div class="card ops-card">
          <h3>Penandatangan Laporan Summary Driver (2 Kolom)</h3>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-sum-l', sig.summary.leftLabel, sig.summary.leftNik, sig.summary.leftName, sig.summary.leftTitle)}
            ${renderSigSelector('sig-sum-r', sig.summary.rightLabel, sig.summary.rightNik, sig.summary.rightName, sig.summary.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver SUPPORT (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-sup-l', sig.support.leftLabel, sig.support.leftNik, sig.support.leftName, sig.support.leftTitle)}
            ${renderSigSelector('sig-sup-m', sig.support.midLabel, sig.support.midNik, sig.support.midName, sig.support.midTitle)}
            ${renderSigSelector('sig-sup-r', sig.support.rightLabel, sig.support.rightNik, sig.support.rightName, sig.support.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver INDOOR (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-ind-l', sig.indoor.leftLabel, sig.indoor.leftNik, sig.indoor.leftName, sig.indoor.leftTitle)}
            ${renderSigSelector('sig-ind-m', sig.indoor.midLabel, sig.indoor.midNik, sig.indoor.midName, sig.indoor.midTitle)}
            ${renderSigSelector('sig-ind-r', sig.indoor.rightLabel, sig.indoor.rightNik, sig.indoor.rightName, sig.indoor.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver OUTDOOR (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-out-l', sig.outdoor.leftLabel, sig.outdoor.leftNik, sig.outdoor.leftName, sig.outdoor.leftTitle)}
            ${renderSigSelector('sig-out-m', sig.outdoor.midLabel, sig.outdoor.midNik, sig.outdoor.midName, sig.outdoor.midTitle)}
            ${renderSigSelector('sig-out-r', sig.outdoor.rightLabel, sig.outdoor.rightNik, sig.outdoor.rightName, sig.outdoor.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver RADIN (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-rad-l', sig.radin.leftLabel, sig.radin.leftNik, sig.radin.leftName, sig.radin.leftTitle)}
            ${renderSigSelector('sig-rad-m', sig.radin.midLabel, sig.radin.midNik, sig.radin.midName, sig.radin.midTitle)}
            ${renderSigSelector('sig-rad-r', sig.radin.rightLabel, sig.radin.rightNik, sig.radin.rightName, sig.radin.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Time Check Sheet Sopir (2 Kolom)</h3>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-cs-l', sig.checksheet.leftLabel, sig.checksheet.leftNik, sig.checksheet.leftName, sig.checksheet.leftTitle)}
            ${renderSigSelector('sig-cs-r', sig.checksheet.rightLabel, sig.checksheet.rightNik, sig.checksheet.rightName, sig.checksheet.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Report Absensi &amp; Uang Makan Staff (2 Kolom)</h3>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-stf-l', sig.staffReport.leftLabel, sig.staffReport.leftNik, sig.staffReport.leftName, sig.staffReport.leftTitle)}
            ${renderSigSelector('sig-stf-r', sig.staffReport.rightLabel, sig.staffReport.rightNik, sig.staffReport.rightName, sig.staffReport.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Purchase Requisition / ATK (2 Kolom — Kiri Dibuat Oleh, Kanan Menyetujui)</h3>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-pr-l', s.stationery.prConfig.preparedLabel, s.stationery.prConfig.defaultPreparedNik, s.stationery.prConfig.defaultPreparedName, s.stationery.prConfig.defaultPreparedTitle)}
            ${renderSigSelector('sig-pr-r', s.stationery.prConfig.approvedLabel, s.stationery.prConfig.defaultApprovedNik, s.stationery.prConfig.defaultApprovedName, s.stationery.prConfig.defaultApprovedTitle)}
          </div>
        </div>
      </div>

      <!-- TAB 4: CUTI POLICY -->
      <div class="card ops-card ${activeTab === 'cuti' ? '' : 'hidden'}" data-panel="cuti">
        <h3>Aturan Kuota &amp; Gerbang Konfirmasi Cuti</h3>
        <div class="ops-form-grid">
          <label class="ops-field"><span>Kuota Cuti Tahunan Default</span><input id="set-cuti-quota" type="number" class="input" value="${s.cuti.defaultAnnualQuota}"></label>
          <label class="ops-field"><span>Potongan Cuti Bersama</span><input id="set-cuti-bersama" type="number" class="input" value="${s.cuti.cutiBersamaDeduction}"></label>
          <label class="ops-field"><span>Ambang Hari Peringatan Pembaruan</span><input id="set-cuti-days" type="number" class="input" value="${s.cuti.confirmationDaysThreshold}"></label>
          <label class="ops-check"><input id="set-cuti-gate" type="checkbox" ${s.cuti.enableConfirmationGate ? 'checked' : ''}> <span>Aktifkan Gerbang Konfirmasi Pembaruan Cuti</span></label>
        </div>
      </div>

      <!-- TAB 5: STATIONERY & DEPARTEMEN -->
      <div class="ops-stack ${activeTab === 'stationery' ? '' : 'hidden'}" data-panel="stationery">
        <div class="card ops-card">
          <h3>Pengaturan Stationery / ATK, Departemen &amp; Purchase Plan</h3>
          <div class="ops-flash-banner ops-flash-info" style="margin-bottom:12px">
            <b>Logika Minimum Stock (Otomatis):</b> Minimum Stock pada Purchase Plan dihitung otomatis dengan rumus <code>2 &times; Kebutuhan Rata-Rata Periode</code> (bukan input manual).
          </div>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Horizon Rencana Pembelian</span>
              <select id="set-stk-horizon" class="input">
                <option value="1w" ${s.stationery.purchaseHorizon === '1w' ? 'selected' : ''}>1 Minggu (7 hari)</option>
                <option value="2w" ${s.stationery.purchaseHorizon === '2w' ? 'selected' : ''}>2 Minggu (14 hari)</option>
                <option value="1m" ${s.stationery.purchaseHorizon === '1m' ? 'selected' : ''}>1 Bulan (30 hari)</option>
              </select>
            </label>
            <label class="ops-field"><span>Faktor Pengaman (Safety Multiplier)</span><input id="set-stk-safety" type="number" step="0.1" class="input" value="${s.stationery.safetyStockMultiplier}"></label>
            <label class="ops-field"><span>Min Qty Fast Moving</span><input id="set-stk-fast-qty" type="number" class="input" value="${s.stationery.fastMovingMinOutQty}"></label>
            <label class="ops-field"><span>Min Frekuensi Fast Moving</span><input id="set-stk-fast-freq" type="number" class="input" value="${s.stationery.fastMovingMinFreq}"></label>
            <label class="ops-field"><span>Mode Skor ATK</span>
              <select id="set-stk-score" class="input">
                <option value="legacy_excel" ${s.stationery.scoringMode === 'legacy_excel' ? 'selected' : ''}>Legacy Excel (Qty + Freq)</option>
                <option value="weighted" ${s.stationery.scoringMode === 'weighted' ? 'selected' : ''}>Weighted (0.6 Qty + 0.4 Freq)</option>
              </select>
            </label>
            <label class="ops-field"><span>Daftar Departemen (Pisah koma)</span><input id="set-stk-slocs" type="text" class="input" value="${esc(s.stationery.canonicalSlocs.join(', '))}"></label>
          </div>
        </div>

        <div class="card ops-card">
          <h3>Aturan Ranking Frequency Otomatis (Berdasarkan Global Rank Pemakaian)</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field"><span>Batas Maks. Rank 1</span><input id="set-stk-ft-vf-max" type="number" min="1" class="input" value="${s.stationery.frequencyTiers.veryFastMaxRank}"></label>
            <label class="ops-field"><span>Label Rank 1 – Batas 1</span><input id="set-stk-ft-vf-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.veryFastLabel)}"></label>
            <label class="ops-field"><span>Batas Maks. Rank 2</span><input id="set-stk-ft-f-max" type="number" min="2" class="input" value="${s.stationery.frequencyTiers.fastMaxRank}"></label>
            <label class="ops-field"><span>Label Rank Berikutnya (2)</span><input id="set-stk-ft-f-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.fastLabel)}"></label>
            <label class="ops-field"><span>Batas Maks. Rank 3</span><input id="set-stk-ft-s-max" type="number" min="3" class="input" value="${s.stationery.frequencyTiers.slowMaxRank}"></label>
            <label class="ops-field"><span>Label Rank Berikutnya (3)</span><input id="set-stk-ft-s-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.slowLabel)}"></label>
            <label class="ops-field"><span>Label Sisa Rank (&gt; Batas 3)</span><input id="set-stk-ft-vs-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.verySlowLabel)}"></label>
          </div>
        </div>

        <div class="card ops-card">
          <h3>Komponen Dokumen &amp; Cetak Purchase Requisition (PR)</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field"><span>Judul Dokumen Halaman 1</span><input id="set-stk-pr-title" type="text" class="input" value="${esc(s.stationery.prConfig.prTitle)}"></label>
            <label class="ops-field"><span>Judul Dokumen Lampiran (Hal 2+)</span><input id="set-stk-pr-att-title" type="text" class="input" value="${esc(s.stationery.prConfig.attachmentTitle)}"></label>
            <label class="ops-field"><span>Default Judul Draft PR</span><input id="set-stk-pr-draft-title" type="text" class="input" value="${esc(s.stationery.prConfig.defaultDraftTitle || 'Purchase Requisition ATK')}"></label>
            <label class="ops-field"><span>Prefix Kode Draft PR</span><input id="set-stk-pr-prefix" type="text" class="input" value="${esc(s.stationery.prConfig.draftPrefix)}"></label>
            <label class="ops-field"><span>Lokasi Default Dokumen</span><input id="set-stk-pr-loc" type="text" class="input" value="${esc(s.stationery.prConfig.locationLabel)}"></label>
            <label class="ops-field"><span>Satuan Qty pada Hal 1 PR</span>
              <select id="set-stk-pr-qty-mode" class="input">
                <option value="purchase_unit" ${s.stationery.prConfig.qtyPrintMode === 'purchase_unit' ? 'selected' : ''}>Purchase Unit (PACK / RIM / dll)</option>
                <option value="converted_unit" ${s.stationery.prConfig.qtyPrintMode === 'converted_unit' ? 'selected' : ''}>Converted Unit (PCS / Stok Dasar)</option>
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>
  `;

  host.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.tab;
      if (!nextTab) return;
      host.dataset.opsSetTab = nextTab;
      host.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === nextTab));
      host.querySelectorAll('[data-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.panel !== nextTab));
    });
  });

  // Dynamic employee picker for Signatories
  host.querySelectorAll('.ops-sig-emp-pick').forEach(sel => {
    sel.addEventListener('change', () => {
      const opt = sel.selectedOptions[0];
      const prefix = sel.dataset.targetPrefix;
      if (!opt || !opt.value) return;
      host.querySelector(`#${prefix}-nik`).value = opt.value;
      host.querySelector(`#${prefix}-name`).value = opt.dataset.name || '';
      if (opt.dataset.pos) host.querySelector(`#${prefix}-title`).value = opt.dataset.pos;
    });
  });

  // Repeater bindings for Kiln Dry, Manual Exceptions, Tariff tables
  host.querySelectorAll('.ws-kiln-del, .ws-exc-del, .drv-t-del').forEach(btn => {
    btn.addEventListener('click', () => btn.closest('tr')?.remove());
  });

  host.querySelector('#ws-kiln-add')?.addEventListener('click', () => {
    const tr = document.createElement('tr');
    tr.className = 'ws-kiln-row';
    tr.innerHTML = `
      <td><select class="input ws-kiln-emp">${empOptions('')}</select></td>
      <td><input type="time" class="input ws-kiln-wds" value="07:30"></td>
      <td><input type="time" class="input ws-kiln-wde" value="17:00"></td>
      <td><input type="time" class="input ws-kiln-ss" value="07:30"></td>
      <td><input type="time" class="input ws-kiln-se" value="12:00"></td>
      <td><input type="text" class="input ws-kiln-note" value="Jadwal Khusus Kiln Dry — MMD"></td>
      <td><button type="button" class="btn btn-sm btn-secondary ws-kiln-del">Hapus</button></td>
    `;
    tr.querySelector('.ws-kiln-del').addEventListener('click', () => tr.remove());
    host.querySelector('#ws-kiln-tbody')?.appendChild(tr);
  });

  host.querySelector('#ws-exc-add')?.addEventListener('click', () => {
    host.querySelector('#ws-exc-tbody .ws-exc-empty')?.remove();
    const tr = document.createElement('tr');
    tr.className = 'ws-exc-row';
    tr.innerHTML = `
      <td><select class="input ws-exc-emp">${empOptions('')}</select></td>
      <td><input type="text" class="input ws-exc-hb" value="Pengecualian Manual"></td>
      <td><input type="time" class="input ws-exc-wds" value="07:30"></td>
      <td><input type="time" class="input ws-exc-wde" value="17:00"></td>
      <td><input type="time" class="input ws-exc-ss" value="07:30"></td>
      <td><input type="time" class="input ws-exc-se" value="12:00"></td>
      <td><input type="text" class="input ws-exc-reason" placeholder="Alasan khusus"></td>
      <td><button type="button" class="btn btn-sm btn-secondary ws-exc-del">Hapus</button></td>
    `;
    tr.querySelector('.ws-exc-del').addEventListener('click', () => tr.remove());
    host.querySelector('#ws-exc-tbody')?.appendChild(tr);
  });

  const bindMealExceptionRow = rowEl => {
    const modeSel = rowEl.querySelector('.meal-exc-mode');
    const wdInp = rowEl.querySelector('.meal-exc-wd');
    const satInp = rowEl.querySelector('.meal-exc-sat');
    const syncAmounts = () => {
      const isCustom = modeSel?.value === 'custom_amount';
      if (wdInp) wdInp.disabled = !isCustom;
      if (satInp) satInp.disabled = !isCustom;
    };
    modeSel?.addEventListener('change', () => {
      syncAmounts();
      if (modeSel.value === 'custom_amount') {
        if (wdInp && Number(wdInp.value) === 0) wdInp.value = String(s.attendance.mealAllowanceAmount ?? 10000);
        if (satInp && Number(satInp.value) === 0) satInp.value = String(s.attendance.saturdayMealAllowanceAmount ?? 7500);
      }
    });
    rowEl.querySelector('.meal-exc-del')?.addEventListener('click', () => rowEl.remove());
    syncAmounts();
  };
  host.querySelectorAll('.meal-exc-row').forEach(bindMealExceptionRow);

  host.querySelector('#meal-exc-add')?.addEventListener('click', () => {
    host.querySelector('#meal-exc-tbody .meal-exc-empty')?.remove();
    const tr = document.createElement('tr');
    tr.className = 'meal-exc-row';
    tr.innerHTML = `
      <td><select class="input meal-exc-emp">${empOptions('')}</select></td>
      <td>
        <select class="input meal-exc-mode">
          <option value="none">Tidak Dapat (Rp 0)</option>
          <option value="custom_amount">Nominal Khusus</option>
        </select>
      </td>
      <td><input type="number" min="0" class="input meal-exc-wd" value="0" disabled></td>
      <td><input type="number" min="0" class="input meal-exc-sat" value="0" disabled></td>
      <td>
        <label class="ops-check" style="margin:0;white-space:nowrap">
          <input type="checkbox" class="meal-exc-ekstra">
          <span>Tetap dapat OT</span>
        </label>
      </td>
      <td><input type="text" class="input meal-exc-reason" placeholder="Contoh: Tunjangan makan bulanan"></td>
      <td><button type="button" class="btn btn-sm btn-secondary meal-exc-del">Hapus</button></td>
    `;
    bindMealExceptionRow(tr);
    host.querySelector('#meal-exc-tbody')?.appendChild(tr);
  });

  const addTariffRow = (tbodyId, rowClass) => {
    const tr = document.createElement('tr');
    tr.className = rowClass;
    tr.innerHTML = `
      <td><input type="number" step="0.5" class="input drv-t-hr" value="0"></td>
      <td><input type="number" class="input drv-t-amt" value="0"></td>
      <td><button type="button" class="btn btn-sm btn-secondary drv-t-del">Hapus</button></td>
    `;
    tr.querySelector('.drv-t-del').addEventListener('click', () => tr.remove());
    host.querySelector(`#${tbodyId}`)?.appendChild(tr);
  };
  host.querySelector('#drv-wk-tariff-add')?.addEventListener('click', () => addTariffRow('drv-wk-tariff-tbody', 'drv-wk-row'));
  host.querySelector('#drv-hol-tariff-add')?.addEventListener('click', () => addTariffRow('drv-hol-tariff-tbody', 'drv-hol-row'));

  // Meal override actions
  host.querySelector('#meal-ov-add')?.addEventListener('click', async () => {
    const empSel = host.querySelector('#meal-ov-emp');
    const nik = empSel?.value;
    const empName = empSel?.selectedOptions?.[0]?.dataset?.name || '';
    const workDate = host.querySelector('#meal-ov-date')?.value;
    const eligible = host.querySelector('#meal-ov-eligible')?.value === 'true';
    const reason = host.querySelector('#meal-ov-reason')?.value?.trim() || '';
    if (!nik || !workDate) {
      showInlineBanner(host, 'Pilih karyawan dan tanggal untuk adjust uang makan.', 'error');
      return;
    }
    const row = {
      id: `meal-${compactNik(nik)}-${workDate}`,
      employee_no: nik,
      employee_name: empName,
      work_date: workDate,
      eligible,
      reason,
      updated_at: new Date().toISOString()
    };
    const nextList = [...(state.staffMealOverrides || [])];
    const idx = nextList.findIndex(x => compactNik(x.employee_no) === compactNik(nik) && x.work_date === workDate);
    if (idx >= 0) nextList[idx] = row;
    else nextList.push(row);
    state.staffMealOverrides = nextList;
    if (ctx.isDemoMode) saveDemoOpsState(state);
    else {
      await ctx.supabase.from('staff_meal_overrides').upsert(row, { onConflict: 'employee_no,work_date' });
      invalidateOpsStateCache();
    }
    await renderOpsSettingsView(host, ctx);
    showInlineBanner(host, `Adjust uang makan ${empName} (${workDate}) tersimpan.`, 'ok');
  });

  host.querySelectorAll('.meal-ov-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      state.staffMealOverrides = (state.staffMealOverrides || []).filter(m => m.id !== id);
      if (ctx.isDemoMode) saveDemoOpsState(state);
      else {
        await ctx.supabase.from('staff_meal_overrides').delete().eq('id', id);
        invalidateOpsStateCache();
      }
      renderOpsSettingsView(host, ctx);
    });
  });

  host.querySelector('#ops-set-reset')?.addEventListener('click', async () => {
    state.settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
    if (ctx.isDemoMode) saveDemoOpsState(state);
    else {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [{ key: OPS_SETTINGS_KEY, value: state.settings }]);
      if (error) {
        showInlineBanner(host, `Gagal mereset pengaturan: ${formatAppError(error)}`, 'error');
        return;
      }
      invalidateOpsStateCache();
    }
    await renderOpsSettingsView(host, ctx);
    showInlineBanner(host, 'Seluruh parameter dikembalikan ke standar default.', 'ok');
  });

  host.querySelector('#ops-set-save')?.addEventListener('click', async () => {
    try {
      const kilnDryPersonnel = [...host.querySelectorAll('.ws-kiln-row')].map(tr => {
        const sel = tr.querySelector('.ws-kiln-emp');
        const opt = sel?.selectedOptions?.[0];
        return {
          employee_no: sel?.value || '',
          full_name: opt?.dataset?.name || '',
          position: opt?.dataset?.pos || 'MMD',
          weekdayStart: tr.querySelector('.ws-kiln-wds')?.value || '07:30',
          weekdayEnd: tr.querySelector('.ws-kiln-wde')?.value || '17:00',
          saturdayStart: tr.querySelector('.ws-kiln-ss')?.value || '07:30',
          saturdayEnd: tr.querySelector('.ws-kiln-se')?.value || '12:00',
          notes: tr.querySelector('.ws-kiln-note')?.value?.trim() || ''
        };
      }).filter(x => x.employee_no || x.full_name);

      const manualExceptions = [...host.querySelectorAll('.ws-exc-row')].map((tr, i) => {
        const sel = tr.querySelector('.ws-exc-emp');
        const opt = sel?.selectedOptions?.[0];
        return {
          id: `exc-${i + 1}`,
          employee_no: sel?.value || '',
          full_name: opt?.dataset?.name || '',
          homeBase: tr.querySelector('.ws-exc-hb')?.value?.trim() || 'Pengecualian Manual',
          weekdayStart: tr.querySelector('.ws-exc-wds')?.value || '07:30',
          weekdayEnd: tr.querySelector('.ws-exc-wde')?.value || '17:00',
          saturdayStart: tr.querySelector('.ws-exc-ss')?.value || '07:30',
          saturdayEnd: tr.querySelector('.ws-exc-se')?.value || '12:00',
          reason: tr.querySelector('.ws-exc-reason')?.value?.trim() || ''
        };
      }).filter(x => x.employee_no || x.full_name);

      const readTariffRows = (selector, fb) => {
        const rows = [...host.querySelectorAll(selector)].map(tr => ({
          hours: Number(tr.querySelector('.drv-t-hr')?.value || 0),
          amount: Math.round(Number(tr.querySelector('.drv-t-amt')?.value || 0))
        })).filter(r => Number.isFinite(r.hours) && r.hours >= 0 && r.amount >= 0);
        return rows.length ? rows : fb;
      };

      const readSig = prefix => ({
        label: host.querySelector(`#${prefix}-label`)?.value?.trim() || '',
        nik: host.querySelector(`#${prefix}-nik`)?.value?.trim() || '',
        name: host.querySelector(`#${prefix}-name`)?.value?.trim() || '',
        title: host.querySelector(`#${prefix}-title`)?.value?.trim() || ''
      });
      const readThreeSig = p => {
        const l = readSig(`${p}-l`);
        const m = readSig(`${p}-m`);
        const r = readSig(`${p}-r`);
        return {
          leftLabel: l.label, leftNik: l.nik, leftName: l.name, leftTitle: l.title,
          midLabel: m.label, midNik: m.nik, midName: m.name, midTitle: m.title,
          rightLabel: r.label, rightNik: r.nik, rightName: r.name, rightTitle: r.title
        };
      };
      const sumL = readSig('sig-sum-l');
      const sumR = readSig('sig-sum-r');
      const supportSig = readThreeSig('sig-sup');
      const indoorSig = readThreeSig('sig-ind');
      const outdoorSig = readThreeSig('sig-out');
      const radinSig = readThreeSig('sig-rad');
      const csL = readSig('sig-cs-l');
      const csR = readSig('sig-cs-r');
      const stfL = readSig('sig-stf-l');
      const stfR = readSig('sig-stf-r');
      const prL = readSig('sig-pr-l');
      const prR = readSig('sig-pr-r');

      const codebook = {};
      for (const c of STAFF_ATTENDANCE_CODE_ORDER) {
        codebook[c] = host.querySelector(`#set-att-cb-${c}`)?.value?.trim() || DEFAULT_STAFF_CODEBOOK[c];
      }
      const includeHInReportTotals = Boolean(host.querySelector('#set-att-rep-inc-h')?.checked);
      const staffReportTotalColumns = includeHInReportTotals
        ? ['H', 'S', 'I', 'A', 'T', 'PA', 'CT', 'L', 'DS']
        : ['S', 'I', 'A', 'T', 'PA', 'CT', 'L', 'DS'];

      const slocArr = host.querySelector('#set-stk-slocs').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
      const exclArr = host.querySelector('#set-drv-excl').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);

      const mealExceptions = [...host.querySelectorAll('.meal-exc-row')].map((tr, i) => {
        const sel = tr.querySelector('.meal-exc-emp');
        const opt = sel?.selectedOptions?.[0];
        const mode = tr.querySelector('.meal-exc-mode')?.value === 'custom_amount' ? 'custom_amount' : 'none';
        return {
          id: `mexc-${i + 1}`,
          employee_no: sel?.value || '',
          full_name: opt?.dataset?.name || '',
          mode,
          weekdayAmount: mode === 'custom_amount' ? Number(tr.querySelector('.meal-exc-wd')?.value || 0) : 0,
          saturdayAmount: mode === 'custom_amount' ? Number(tr.querySelector('.meal-exc-sat')?.value || 0) : 0,
          includeEkstraMeal: Boolean(tr.querySelector('.meal-exc-ekstra')?.checked),
          reason: tr.querySelector('.meal-exc-reason')?.value?.trim() || ''
        };
      }).filter(x => x.employee_no || x.full_name);

      const next = normalizeOpsSettings({
        attendance: {
          ...s.attendance,
          cutoffStartDay: host.querySelector('#set-att-start').value,
          cutoffEndDay: host.querySelector('#set-att-end').value,
          lateThresholdMinutes: host.querySelector('#set-att-late-min').value,
          earlyLeaveThresholdMinutes: host.querySelector('#set-att-early-min').value,
          lateAndEarlyPriority: host.querySelector('#set-att-late-pa-prio').value,
          mealThresholdMinutes: host.querySelector('#set-att-meal-min').value,
          mealAllowanceEnabled: Boolean(host.querySelector('#set-att-meal-enabled')?.checked),
          mealAllowanceAmount: host.querySelector('#set-att-meal-amt').value,
          earlyLeaveMealForfeitEnabled: Boolean(host.querySelector('#set-att-early-meal-enabled')?.checked),
          earlyLeaveMealCutoffTime: host.querySelector('#set-att-early-meal-cut')?.value || '15:00',
          saturdayMealEnabled: Boolean(host.querySelector('#set-att-sat-meal-enabled')?.checked),
          saturdayMealRequireCutoff: Boolean(host.querySelector('#set-att-sat-meal-req-cut')?.checked),
          saturdayMealCutoffTime: host.querySelector('#set-att-sat-meal-cut')?.value || '15:00',
          saturdayMealAllowanceAmount: host.querySelector('#set-att-sat-meal-amt')?.value ?? 7500,
          holidayMealEnabled: Boolean(host.querySelector('#set-att-hol-meal-enabled')?.checked),
          holidayMealAmount: host.querySelector('#set-att-hol-meal-amt')?.value ?? 10000,
          mealRequireCheckout: Boolean(host.querySelector('#set-att-meal-req-out')?.checked),
          ekstraMealEnabled: Boolean(host.querySelector('#set-att-em-enabled')?.checked),
          ekstraMealMinHours: host.querySelector('#set-att-em-min-hrs')?.value ?? 2,
          ekstraMealFirst2hAmount: host.querySelector('#set-att-em-1')?.value ?? 6000,
          ekstraMealSecond2hAmount: host.querySelector('#set-att-em-2')?.value ?? 8000,
          ekstraMealNext2hAmount: host.querySelector('#set-att-em-3')?.value ?? 10000,
          mealPeriodStartDay: host.querySelector('#set-att-meal-start').value,
          mealPeriodLengthDays: host.querySelector('#set-att-meal-len').value,
          mealAutoOnManualHadir: Boolean(host.querySelector('#set-att-meal-manual-h')?.checked),
          mealExceptions,
          includeHInReportTotals,
          staffReportTotalColumns,
          codebook,
          mitraLateCutoffTime: host.querySelector('#set-att-mitra-late').value,
          radinLateCutoffTime: host.querySelector('#set-att-radin-late').value,
          workingDaysBasis: host.querySelector('#set-att-basis').value,
          maxPaidDaysCap: host.querySelector('#set-att-cap').value,
          latePenaltyWeight: host.querySelector('#set-att-tweight').value,
          holidayCreditWeight: host.querySelector('#set-att-hweight').value,
          warningAbsenceThreshold: host.querySelector('#set-att-warn').value,
          autoMarkNoPunchAs: host.querySelector('#set-att-nopunch').value,
          exemptDriverLateFlag: host.querySelector('#set-att-exempt-drv').checked,
          preserveConfirmedReviews: host.querySelector('#set-att-lock-rev').checked,
          workSchedules: {
            pasuruan: {
              label: s.attendance.workSchedules.pasuruan.label,
              weekdayStart: host.querySelector('#ws-pas-wd-s').value,
              weekdayEnd: host.querySelector('#ws-pas-wd-e').value,
              saturdayStart: host.querySelector('#ws-pas-sat-s').value,
              saturdayEnd: host.querySelector('#ws-pas-sat-e').value
            },
            surabayaJakarta: {
              label: s.attendance.workSchedules.surabayaJakarta.label,
              weekdayStart: host.querySelector('#ws-sby-wd-s').value,
              weekdayEnd: host.querySelector('#ws-sby-wd-e').value,
              saturdayStart: host.querySelector('#ws-sby-sat-s').value,
              saturdayEnd: host.querySelector('#ws-sby-sat-e').value
            },
            kilnDryPersonnel,
            manualExceptions,
            radinPolicy: s.attendance.workSchedules.radinPolicy
          }
        },
        cuti: {
          ...s.cuti,
          defaultAnnualQuota: host.querySelector('#set-cuti-quota').value,
          cutiBersamaDeduction: host.querySelector('#set-cuti-bersama').value,
          confirmationDaysThreshold: host.querySelector('#set-cuti-days').value,
          enableConfirmationGate: host.querySelector('#set-cuti-gate').checked
        },
        driver: {
          ...s.driver,
          requiredPositionKeyword: host.querySelector('#set-drv-pos').value,
          excludedDriverNames: exclArr,
          weekdayNormalHours: host.querySelector('#set-drv-wd-norm').value,
          saturdayNormalHours: host.querySelector('#set-drv-sat-norm').value,
          defaultMonthlyWage: host.querySelector('#set-drv-monthly').value,
          workingDayDivisor: host.querySelector('#set-drv-div').value,
          defaultDailyWage: host.querySelector('#set-drv-daily').value,
          bpjsDefaultAmount: host.querySelector('#set-drv-bpjs').value,
          bpjsPeriodRule: host.querySelector('#set-drv-bpjs-rule').value,
          overtimeBreakThresholdHours: host.querySelector('#set-drv-brk-thr').value,
          overtimeBreakDeductionHours: host.querySelector('#set-drv-brk-ded').value,
          reportLocationLabel: host.querySelector('#set-drv-loc').value,
          sectionHighlightColor: host.querySelector('#set-drv-sec-hl')?.value || '#ffff00',
          extraWeekdayHalfHourIncrement: host.querySelector('#set-drv-wk-ext').value,
          extraHolidayHalfHourIncrement: host.querySelector('#set-drv-hol-ext').value,
          payrollRulesConfirmed: host.querySelector('#set-drv-confirmed').checked,
          weekdayOvertimeTariff: readTariffRows('.drv-wk-row', DEFAULT_WEEKDAY_OVERTIME_TARIFF),
          holidayOvertimeTariff: readTariffRows('.drv-hol-row', DEFAULT_HOLIDAY_OVERTIME_TARIFF),
          signatories: {
            summary: {
              leftLabel: sumL.label, leftNik: sumL.nik, leftName: sumL.name, leftTitle: sumL.title,
              rightLabel: sumR.label, rightNik: sumR.nik, rightName: sumR.name, rightTitle: sumR.title
            },
            support: supportSig,
            indoor: indoorSig,
            outdoor: outdoorSig,
            department: supportSig,
            radin: radinSig,
            checksheet: {
              leftLabel: csL.label, leftNik: csL.nik, leftName: csL.name, leftTitle: csL.title,
              rightLabel: csR.label, rightNik: csR.nik, rightName: csR.name, rightTitle: csR.title
            },
            staffReport: {
              leftLabel: stfL.label, leftNik: stfL.nik, leftName: stfL.name, leftTitle: stfL.title,
              rightLabel: stfR.label, rightNik: stfR.nik, rightName: stfR.name, rightTitle: stfR.title
            }
          }
        },
        stationery: {
          ...s.stationery,
          purchaseHorizon: host.querySelector('#set-stk-horizon').value,
          safetyStockMultiplier: host.querySelector('#set-stk-safety').value,
          fastMovingMinOutQty: host.querySelector('#set-stk-fast-qty').value,
          fastMovingMinFreq: host.querySelector('#set-stk-fast-freq').value,
          scoringMode: host.querySelector('#set-stk-score').value,
          canonicalSlocs: slocArr,
          frequencyTiers: {
            veryFastMaxRank: host.querySelector('#set-stk-ft-vf-max')?.value ?? 10,
            veryFastLabel: host.querySelector('#set-stk-ft-vf-lbl')?.value || 'Very Fast Moving',
            fastMaxRank: host.querySelector('#set-stk-ft-f-max')?.value ?? 30,
            fastLabel: host.querySelector('#set-stk-ft-f-lbl')?.value || 'Fast Moving',
            slowMaxRank: host.querySelector('#set-stk-ft-s-max')?.value ?? 50,
            slowLabel: host.querySelector('#set-stk-ft-s-lbl')?.value || 'Slow Moving',
            verySlowLabel: host.querySelector('#set-stk-ft-vs-lbl')?.value || 'Very Slow Moving'
          },
          prConfig: {
            ...s.stationery.prConfig,
            prTitle: host.querySelector('#set-stk-pr-title')?.value || 'PURCHASE REQUISITION',
            attachmentTitle: host.querySelector('#set-stk-pr-att-title')?.value || 'LAMPIRAN PURCHASE REQUISITION',
            defaultDraftTitle: host.querySelector('#set-stk-pr-draft-title')?.value || 'Purchase Requisition ATK',
            draftPrefix: host.querySelector('#set-stk-pr-prefix')?.value || 'PR',
            locationLabel: host.querySelector('#set-stk-pr-loc')?.value || 'Pasuruan',
            preparedLabel: prL.label || 'Dibuat oleh,',
            approvedLabel: prR.label || 'Menyetujui,',
            signatureLayout: 'columns',
            qtyPrintMode: host.querySelector('#set-stk-pr-qty-mode')?.value || 'purchase_unit',
            defaultPreparedNik: prL.nik || '',
            defaultPreparedName: prL.name || 'AYUK NUR KHOTIFAH',
            defaultPreparedTitle: prL.title || 'STAFF HR & GA',
            defaultApprovedNik: prR.nik || '',
            defaultApprovedName: prR.name || 'SAMSUL HARIYADI',
            defaultApprovedTitle: prR.title || 'HR & GA MANAGER'
          }
        }
      });

      state.settings = next;
      state.stationeryDepartments = normalizeStationeryDepartments(
        next.stationery.canonicalSlocs.map((name, idx) => ({
          id: `dept-${String(101 + idx)}`,
          dept_code: String(101 + idx),
          name
        })),
        next.stationery.canonicalSlocs
      );
      saveStoredDepartments(state.stationeryDepartments);
      if (ctx.isDemoMode) {
        saveDemoOpsState(state);
      } else {
        const { error } = await savePortalSettingsBatch(ctx.supabase, [
          { key: OPS_SETTINGS_KEY, value: next },
          { key: STATIONERY_DEPTS_KEY, value: state.stationeryDepartments }
        ]);
        if (error) throw error;
        invalidateOpsStateCache();
      }
      await renderOpsSettingsView(host, ctx);
      showInlineBanner(host, 'Seluruh konfigurasi Jadwal Kerja, Driver, Tarif & Penandatangan berhasil disimpan.', 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Periksa input pengaturan sebelum menyimpan.'), 'error');
    }
  });
}

// ============================================================================
// 7. ATK DATA IMPORT ACTIONS (Used by System Settings -> Data Import)
// ============================================================================
export async function importStationeryMasterAction(ctx, { rawRows = [], replaceExisting = false } = {}) {
  const state = await loadOpsState(ctx, true);
  const parsed = parseStationeryMasterImportRows(rawRows);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada baris Master Item ATK valid.');
  }

  const res = importStationeryMasterDataset({
    existingItems: state.stationeryItems,
    existingLedger: state.stationeryMovements,
    parsedRows: parsed.rows,
    replaceExisting
  });

  const nextMeta = extractMaterialMetaMap(res.items);
  saveStoredMaterialMeta(nextMeta);

  if (ctx.isDemoMode || !ctx.supabase) {
    state.stationeryItems = res.items;
    state.stationeryMovements = res.ledger;
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    let itemsToPersist = res.items;

    if (replaceExisting) {
      const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
      if (delMvErr) throw delMvErr;
      const { error: delItemErr } = await sb.from('stationery_items').delete().neq('id', '');
      if (delItemErr) throw delItemErr;
    } else {
      // Align IDs to any existing SQL rows matching item_code or item_name to avoid UNIQUE constraint errors
      const { data: dbRows } = await sb.from('stationery_items').select('id, item_code, item_name');
      const byCode = new Map((dbRows || []).map(r => [normalizeMaterialCode(r.item_code, 0), r.id]));
      const byName = new Map((dbRows || []).map(r => [String(r.item_name || '').trim().toUpperCase(), r.id]));
      itemsToPersist = res.items.map(it => {
        const matchedId = byCode.get(normalizeMaterialCode(it.item_code, 0)) || byName.get(String(it.item_name || '').trim().toUpperCase());
        return matchedId ? { ...it, id: matchedId } : it;
      });
    }

    const sqlPayloads = itemsToPersist.map(toSqlStationeryItemRow);
    for (let i = 0; i < sqlPayloads.length; i += 100) {
      const batch = sqlPayloads.slice(i, i + 100);
      const { error } = await sb.from('stationery_items').upsert(batch, { onConflict: 'id' });
      if (error) throw error;
    }
    await savePortalSettingsBatch(sb, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
    invalidateOpsStateCache();
  }

  return {
    ...res,
    parseErrors: parsed.errors,
    parsedCount: parsed.rows.length
  };
}

export async function importStationeryMovementsAction(ctx, {
  rawRows = [],
  replaceLedger = false,
  autoSeedOpeningIfShort = true
} = {}) {
  const state = await loadOpsState(ctx, true);
  const parsed = parseStationeryMovementImportRows(rawRows, state.settings);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada transaksi Stock Movement ATK yang valid.');
  }

  const res = importStationeryMovementsDataset({
    items: state.stationeryItems,
    existingLedger: state.stationeryMovements,
    parsedRows: parsed.rows,
    replaceLedger,
    autoSeedOpeningIfShort,
    createdBy: ctx.profile?.displayName || ctx.profile?.username || 'HR Admin',
    settings: state.settings
  });

  const nextMeta = extractMaterialMetaMap(res.items);
  saveStoredMaterialMeta(nextMeta);

  if (ctx.isDemoMode || !ctx.supabase) {
    state.stationeryItems = res.items;
    state.stationeryMovements = res.ledger;
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    const { data: dbRows } = await sb.from('stationery_items').select('id, item_code, item_name');
    const byCode = new Map((dbRows || []).map(r => [normalizeMaterialCode(r.item_code, 0), r.id]));
    const byName = new Map((dbRows || []).map(r => [String(r.item_name || '').trim().toUpperCase(), r.id]));

    const remappedIdMap = new Map();
    const itemsToPersist = res.items.map(it => {
      const matchedId = byCode.get(normalizeMaterialCode(it.item_code, 0)) || byName.get(String(it.item_name || '').trim().toUpperCase());
      if (matchedId && matchedId !== it.id) {
        remappedIdMap.set(it.id, matchedId);
        return { ...it, id: matchedId };
      }
      return it;
    });

    if (replaceLedger) {
      const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
      if (delMvErr) throw delMvErr;
    }

    const sqlItems = itemsToPersist.map(toSqlStationeryItemRow);
    for (let i = 0; i < sqlItems.length; i += 100) {
      const batch = sqlItems.slice(i, i + 100);
      const { error: upErr } = await sb.from('stationery_items').upsert(batch, { onConflict: 'id' });
      if (upErr) throw upErr;
    }

    const sqlMovements = res.importedEntries.map(mv => ({
      id: String(mv.id),
      tx_date: String(mv.tx_date).slice(0, 10),
      tx_type: String(mv.tx_type),
      item_id: remappedIdMap.get(mv.item_id) || String(mv.item_id),
      item_code: String(mv.item_code || ''),
      item_name: String(mv.item_name || ''),
      qty: Number(mv.qty || 0),
      unit: String(mv.unit || 'PCS'),
      sloc_raw: String(mv.sloc_raw || mv.sloc_canonical || 'HR GA'),
      sloc_canonical: String(mv.sloc_canonical || mv.sloc_raw || 'HR GA'),
      reference_no: '',
      balance_before: Number(mv.balance_before ?? 0),
      balance_after: Number(mv.balance_after ?? 0),
      notes: String(mv.notes || ''),
      created_by: String(mv.created_by || 'HR Admin')
    }));

    for (let i = 0; i < sqlMovements.length; i += 100) {
      const batch = sqlMovements.slice(i, i + 100);
      const { error: insErr } = await sb.from('stationery_movements').insert(batch);
      if (insErr) throw insErr;
    }

    await savePortalSettingsBatch(sb, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
    invalidateOpsStateCache();
  }

  return {
    ...res,
    parseErrors: parsed.errors,
    parsedCount: parsed.rows.length
  };
}

export async function clearStationeryStockAndMovementsAction(ctx) {
  const state = await loadOpsState(ctx, true);
  const zeroedItems = normalizeStationeryItems(state.stationeryItems || []).map(it => ({
    ...it,
    opening_stock: 0,
    current_stock: 0
  }));
  state.stationeryItems = zeroedItems;
  state.stationeryMovements = [];
  try { localStorage.setItem(ATK_STOCK_CLEANUP_KEY, '1'); } catch {}

  if (ctx.isDemoMode || !ctx.supabase) {
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
    if (delMvErr) throw delMvErr;
    const { error: upItemErr } = await sb
      .from('stationery_items')
      .update({ opening_stock: 0, current_stock: 0, updated_at: new Date().toISOString() })
      .neq('id', '');
    if (upItemErr) throw upItemErr;
    invalidateOpsStateCache();
  }

  return { clearedItems: zeroedItems.length };
}

export async function importDriverScheduleAction(ctx, { rawRows = [], replaceExisting = false } = {}) {
  const state = await loadOpsState(ctx, true);
  const allEmployees = getAllKnownEmployees(ctx);
  const parsed = parseDriverScheduleImportRows(rawRows, allEmployees, state.settings);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada jadwal driver yang valid.');
  }
  if (parsed.conflicts.length) {
    throw new Error(parsed.conflicts[0]?.message || 'Terdapat bentrok jam pada file jadwal driver.');
  }

  const keyOf = row => `${row.work_date}|${compactNik(row.employee_no || '')}|${String(row.section || '').toLowerCase()}`;
  const incomingKeys = new Set(parsed.rows.map(keyOf));
  const keptExisting = replaceExisting
    ? []
    : (state.driverSchedules || []).filter(s => !incomingKeys.has(keyOf(s)));

  const mergedValidation = validateDriverSchedules([...keptExisting, ...parsed.rows], allEmployees, state.settings);
  if (!mergedValidation.valid) {
    throw new Error(mergedValidation.conflicts[0]?.message || 'Jadwal import bentrok dengan jadwal driver yang sudah tersimpan.');
  }

  if (ctx.isDemoMode || !ctx.supabase) {
    state.driverSchedules = [...parsed.rows, ...keptExisting];
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    if (replaceExisting) {
      const { error: delAllErr } = await sb.from('driver_daily_schedules').delete().neq('id', '');
      if (delAllErr) throw delAllErr;
    } else {
      const replaceIds = (state.driverSchedules || []).filter(s => incomingKeys.has(keyOf(s))).map(s => s.id).filter(Boolean);
      for (let i = 0; i < replaceIds.length; i += 100) {
        const { error: delErr } = await sb.from('driver_daily_schedules').delete().in('id', replaceIds.slice(i, i + 100));
        if (delErr) throw delErr;
      }
    }
    for (let i = 0; i < parsed.rows.length; i += 100) {
      const batch = parsed.rows.slice(i, i + 100);
      const { error: upErr } = await sb.from('driver_daily_schedules').upsert(batch, { onConflict: 'id' });
      if (upErr) throw upErr;
    }
    invalidateOpsStateCache();
  }

  return {
    importedCount: parsed.rows.length,
    activityCount: parsed.activityCount,
    errors: parsed.errors,
    warnings: parsed.warnings
  };
}

export async function exportDriverScheduleTemplateXlsx(ctx) {
  const state = await loadOpsState(ctx);
  const allEmployees = getAllKnownEmployees(ctx);
  const refRows = buildDriverReferenceRows(allEmployees, state.settings);
  await exportMultiSheetObjectsXlsx('Template_Jadwal_Driver.xlsx', [
    { name: 'Jadwal_Driver', headers: DRIVER_SCHEDULE_IMPORT_HEADERS, rows: DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS },
    { name: 'Ref_Daftar_Driver', headers: DRIVER_REF_HEADERS, rows: refRows }
  ]);
}

// Keep evaluateStaffArrivalStatus and applyStationeryTransaction referenced cleanly
export { evaluateStaffArrivalStatus, applyStationeryTransaction };
