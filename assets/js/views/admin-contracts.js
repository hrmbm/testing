import { $, $$, esc, formatAppError, renderChunkedRows } from '../common.js?v=20261124-hrga-workspace-22';
import { formatDmyDash } from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  CONTRACT_WORKFLOW_STORAGE_KEY,
  DOC_TRACKING_FIELDS,
  buildContractWorkspaceQueue,
  formatContractCode,
  getContractPackageInfo,
  getPkwtTypeLabel,
  normalizeContractWorkflowRecord,
  normalizeDocTrackingStatus
} from '../contract-logic.js?v=20261124-hrga-workspace-22';

function saveDemoWorkflowMap(map) {
  try {
    localStorage.setItem(CONTRACT_WORKFLOW_STORAGE_KEY, JSON.stringify([...map.values()]));
  } catch {}
}

function readDemoWorkflowMap() {
  const map = new Map();
  try {
    const raw = JSON.parse(localStorage.getItem(CONTRACT_WORKFLOW_STORAGE_KEY) || '[]');
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const norm = normalizeContractWorkflowRecord(item);
        if (norm.queueKey) map.set(norm.queueKey, norm);
      }
    }
  } catch {}
  return map;
}

export async function fetchContractWorkflowMap({ isDemoMode, supabase }) {
  if (isDemoMode || !supabase) return readDemoWorkflowMap();
  const { data, error } = await supabase
    .from('contract_workflow_records')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(500);
  if (error) return null;
  const map = new Map();
  for (const row of (data || [])) {
    const norm = normalizeContractWorkflowRecord(row);
    if (norm.queueKey) map.set(norm.queueKey, norm);
  }
  return map;
}

export async function persistContractDraft({
  isDemoMode,
  supabase,
  workflowMap,
  record,
  config,
  payload,
  printed = false,
  actorName = 'HR Admin'
}) {
  const queueKey = record.queueKey
    || (record.employeeId ? `exp:${record.employeeId}` : record.interviewId ? `intv:${record.interviewId}` : `name:${record.fullName}`);
  if (!queueKey) throw new Error('Unable to resolve contract queue key.');
  const existing = workflowMap.get(queueKey) || null;
  if (existing && existing.workflowStatus === 'posted') {
    throw new Error('PKWT sudah Posted. Unpost oleh Root Admin terlebih dahulu.');
  }
  const nowIso = new Date().toISOString();
  const startDate = String(payload?.signingDate || config?.signingDate || record.contractStartDate || '').trim().slice(0, 10) || null;
  const endDate = String(payload?.endDate || config?.endDate || record.contractEndDate || '').trim().slice(0, 10) || null;
  const docSequence = String(payload?.docSequence || config?.docSequence || '').trim();
  const contractNumber = String(payload?.no_pkwt || config?.contractNumber || (docSequence ? formatContractCode(docSequence, startDate || nowIso, 'PKWT') : '')).trim();
  const cleanPayload = payload && typeof payload === 'object' ? { ...payload } : {};
  delete cleanPayload.reholzLogoUrl;
  const nextDocStatus = normalizeDocTrackingStatus({
    ...(existing?.docStatus || {}),
    ...(printed ? { printed: true } : {})
  });
  const employeeNik = String(config?.employeeNik || record.employeeNik || existing?.employeeNik || '').trim();
  const rowPayload = {
    queue_key: queueKey,
    workflow_status: 'drafted',
    source_type: record.sourceType || existing?.sourceType || 'final_interview',
    employee_id: record.employeeId || existing?.employeeId || null,
    applicant_id: record.applicantId || existing?.applicantId || null,
    interview_id: record.interviewId || existing?.interviewId || null,
    history_id: existing?.historyId || null,
    full_name: String(config?.employeeName || record.fullName || existing?.fullName || '').trim(),
    employee_nik: employeeNik,
    position: String(config?.employeePosition || record.position || existing?.position || '').trim(),
    department: String(config?.employeeDepartment || record.department || existing?.department || '').trim(),
    doc_sequence: docSequence,
    contract_number: contractNumber,
    contract_start_date: startDate,
    contract_end_date: endDate,
    duration_months: Number(config?.durationMonths || record.durationMonths) || 12,
    pkwt_type: config?.pkwtType || record.pkwtType || 'pkwt',
    salary_tier: config?.salaryTier || record.salaryTier || 'umk_or_above',
    salary: config?.cashWageAmount !== undefined ? Number(config.cashWageAmount) : (record.salary ?? null),
    draft_config: config && typeof config === 'object' ? config : {},
    draft_payload: cleanPayload,
    record_snapshot: {
      ktpNik: record.ktpNik || '',
      homeBase: record.homeBase || 'PASURUAN',
      companyEntity: record.companyEntity || 'MITRA',
      address: config?.employeeAddress || record.address || '',
      phone: record.phone || ''
    },
    doc_status: nextDocStatus,
    drafted_at: nowIso,
    drafted_by: actorName
  };

  let saved;
  if (isDemoMode || !supabase) {
    saved = normalizeContractWorkflowRecord({ ...rowPayload, updated_at: nowIso });
    workflowMap.set(queueKey, saved);
    saveDemoWorkflowMap(workflowMap);
  } else {
    const { data, error } = await supabase
      .from('contract_workflow_records')
      .upsert(rowPayload, { onConflict: 'queue_key' })
      .select('*')
      .single();
    if (error) throw error;
    saved = normalizeContractWorkflowRecord(data);
    workflowMap.set(queueKey, saved);
  }
  return saved;
}

export async function postContractWorkflow({
  isDemoMode,
  supabase,
  workflowMap,
  queueKey,
  actorName = 'HR Admin',
  syncToDirectory
}) {
  const existing = workflowMap.get(queueKey);
  if (!existing || existing.workflowStatus !== 'drafted') {
    throw new Error('Only a Drafted PKWT can be posted.');
  }
  if (!existing.docSequence && !existing.contractNumber) {
    throw new Error('Document Sequence No. is required before posting.');
  }
  if (!existing.draftConfig || !existing.draftPayload) {
    throw new Error('Klik Edit dan Save Draft terlebih dahulu sebelum melakukan Post.');
  }
  const nowIso = new Date().toISOString();
  const synced = await syncToDirectory(queueKey, {
    queueKey,
    record: {
      ...(existing.recordSnapshot || {}),
      queueKey,
      sourceType: existing.sourceType,
      employeeId: existing.employeeId,
      applicantId: existing.applicantId,
      interviewId: existing.interviewId,
      fullName: existing.fullName,
      employeeNik: existing.employeeNik,
      position: existing.position,
      department: existing.department,
      pkwtType: existing.pkwtType,
      salaryTier: existing.salaryTier,
      salary: existing.salary,
      contractStartDate: existing.contractStartDate,
      contractEndDate: existing.contractEndDate,
      durationMonths: existing.durationMonths,
      contractNumber: existing.contractNumber
    },
    config: existing.draftConfig || {},
    payload: existing.draftPayload || {}
  });
  const patch = {
    workflow_status: 'posted',
    history_id: synced?.id || existing.historyId || null,
    employee_id: synced?.employeeId || existing.employeeId || null,
    employee_nik: synced?.employeeNik || existing.employeeNik || '',
    contract_number: synced?.contractNumber || existing.contractNumber || '',
    posted_at: nowIso,
    posted_by: actorName
  };
  let saved;
  if (isDemoMode || !supabase) {
    saved = normalizeContractWorkflowRecord({ ...existing, ...patch, updated_at: nowIso });
    workflowMap.set(queueKey, saved);
    saveDemoWorkflowMap(workflowMap);
  } else {
    const { data, error } = await supabase
      .from('contract_workflow_records')
      .update(patch)
      .eq('queue_key', queueKey)
      .eq('workflow_status', 'drafted')
      .select('*')
      .single();
    if (error) throw error;
    saved = normalizeContractWorkflowRecord(data);
    workflowMap.set(queueKey, saved);
  }
  return { saved, synced };
}

export async function unpostContractWorkflow({
  isDemoMode,
  supabase,
  workflowMap,
  queueKey,
  isRootAdmin,
  actorName = 'Administrator',
  cancelHistoryIfApplied
}) {
  if (!isRootAdmin) {
    throw new Error('Only Root Admin can unpost a posted contract.');
  }
  const existing = workflowMap.get(queueKey);
  if (!existing || existing.workflowStatus !== 'posted') {
    throw new Error('Posted PKWT record not found.');
  }
  const prevHistoryId = existing.historyId || null;
  let saved;
  const nowIso = new Date().toISOString();
  if (isDemoMode || !supabase) {
    saved = normalizeContractWorkflowRecord({
      ...existing,
      workflow_status: 'drafted',
      history_id: null,
      unposted_at: nowIso,
      unposted_by: actorName,
      updated_at: nowIso
    });
    workflowMap.set(queueKey, saved);
    saveDemoWorkflowMap(workflowMap);
  } else {
    const { data, error } = await supabase.rpc('unpost_contract_workflow_rpc', { p_queue_key: queueKey });
    if (error) throw error;
    saved = normalizeContractWorkflowRecord(data);
    workflowMap.set(queueKey, saved);
  }
  if (prevHistoryId && typeof cancelHistoryIfApplied === 'function') {
    await cancelHistoryIfApplied(prevHistoryId);
    if (!isDemoMode && supabase) {
      await supabase
        .from('contract_workflow_records')
        .update({ history_id: null })
        .eq('queue_key', queueKey);
    }
    saved = { ...saved, historyId: null };
    workflowMap.set(queueKey, saved);
    if (isDemoMode || !supabase) saveDemoWorkflowMap(workflowMap);
  }
  return saved;
}

export async function updateContractDocTracking({
  isDemoMode,
  supabase,
  workflowMap,
  queueKey,
  docStatus
}) {
  const existing = workflowMap.get(queueKey);
  if (!existing) throw new Error('Contract record not found.');
  const cleanStatus = normalizeDocTrackingStatus(docStatus);
  const nowIso = new Date().toISOString();
  if (isDemoMode || !supabase) {
    const saved = { ...existing, docStatus: cleanStatus, updatedAt: nowIso };
    workflowMap.set(queueKey, saved);
    saveDemoWorkflowMap(workflowMap);
    return saved;
  }
  const { data, error } = await supabase
    .from('contract_workflow_records')
    .update({ doc_status: cleanStatus })
    .eq('queue_key', queueKey)
    .select('*')
    .single();
  if (error) throw error;
  const saved = normalizeContractWorkflowRecord(data);
  workflowMap.set(queueKey, saved);
  return saved;
}

let activeContractCard = 'draft';

function parseSeqSort(val = '') {
  const m = String(val || '').match(/(\d{1,6})/);
  return m ? Number(m[1]) || 0 : 0;
}

function buildMergedDraftRows(queueRows, workflowMap) {
  const rows = [];
  const seenKeys = new Set();

  for (const row of queueRows) {
    const wf = workflowMap.get(row.queueKey) || null;
    seenKeys.add(row.queueKey);
    rows.push({
      ...row,
      workflowStatus: wf ? wf.workflowStatus : '',
      workflowRecord: wf,
      contractNumber: wf?.contractNumber || row.contractNumber || '',
      contractStartDate: wf?.contractStartDate || row.contractStartDate || '',
      contractEndDate: wf?.contractEndDate || row.contractEndDate || '',
      pkwtType: wf?.pkwtType || row.pkwtType || 'pkwt',
      salaryTier: wf?.salaryTier || row.salaryTier || '',
      salary: wf?.salary ?? row.salary ?? null,
      employeeNik: wf?.employeeNik || row.employeeNik || ''
    });
  }

  // Keep posted/drafted workflow rows visible even after contract renewal extends their end date out of the 2-month queue.
  for (const wf of workflowMap.values()) {
    if (!wf || !wf.queueKey || seenKeys.has(wf.queueKey)) continue;
    const isFinal = wf.sourceType === 'final_interview';
    rows.push({
      queueKey: wf.queueKey,
      priorityGroup: wf.workflowStatus === 'posted' ? 3 : 1,
      sourceType: isFinal ? 'final_interview' : 'expiring_contract',
      sourceBadge: isFinal ? 'Final Interview Passed' : 'Contract Renewal',
      sourceTone: isFinal ? 'green' : 'blue',
      daysRemaining: null,
      bucket: isFinal ? 'final_interview' : 'renewal',
      employeeId: wf.employeeId || null,
      applicantId: wf.applicantId || null,
      interviewId: wf.interviewId || null,
      fullName: wf.fullName || '—',
      employeeNik: wf.employeeNik || '',
      ktpNik: wf.recordSnapshot?.ktpNik || '',
      department: wf.department || '',
      position: wf.position || '',
      homeBase: wf.recordSnapshot?.homeBase || 'PASURUAN',
      companyEntity: wf.recordSnapshot?.companyEntity || 'MITRA',
      address: wf.recordSnapshot?.address || '',
      phone: wf.recordSnapshot?.phone || '',
      salary: wf.salary ?? null,
      salaryTier: wf.salaryTier || 'umk_or_above',
      pkwtType: wf.pkwtType || 'pkwt',
      contractStartDate: wf.contractStartDate || '',
      contractEndDate: wf.contractEndDate || '',
      durationMonths: wf.durationMonths || 12,
      contractNumber: wf.contractNumber || '',
      workStartDate: wf.contractStartDate || '',
      workflowStatus: wf.workflowStatus,
      workflowRecord: wf
    });
  }

  return rows;
}

function buildTrackingRows(workflowMap) {
  return [...workflowMap.values()]
    .filter(wf => wf && wf.workflowStatus === 'posted' && wf.contractNumber)
    .sort((a, b) => {
      const tsA = Date.parse(a.postedAt || a.updatedAt || '') || 0;
      const tsB = Date.parse(b.postedAt || b.updatedAt || '') || 0;
      if (tsB !== tsA) return tsB - tsA;
      return parseSeqSort(b.docSequence || b.contractNumber) - parseSeqSort(a.docSequence || a.contractNumber);
    });
}

function renderDocStatusPills(docStatus) {
  const normalized = normalizeDocTrackingStatus(docStatus);
  const active = DOC_TRACKING_FIELDS.filter(f => normalized[f.key]);
  if (!active.length) return '<span class="subtle">—</span>';
  return `<div class="contracts-doc-status-list">${active.map(f => `<span class="status-pill ${f.tone}">${esc(f.label)}</span>`).join('')}</div>`;
}

export async function renderContractsViewModule(content, ctx) {
  const {
    header,
    emptyRow,
    debounce,
    say,
    isRootAdmin,
    getEmployees,
    getInterviews,
    getApplicants,
    getContractPkwtTypes,
    getContractWorkflowMap,
    getActiveUmkThreshold,
    openPkwtForRecord,
    postContractWorkflowRecord,
    unpostContractWorkflowRecord,
    saveContractDocTracking,
    loadAdminModalsModule,
    loadContractModalModule,
    onRefresh,
    onRerender
  } = ctx;

  const queue = buildContractWorkspaceQueue({
    employees: getEmployees(),
    interviews: getInterviews(),
    applicants: getApplicants(),
    pkwtTypesMap: getContractPkwtTypes()
  });
  const workflowMap = getContractWorkflowMap();
  const mergedRows = buildMergedDraftRows(queue.rows, workflowMap);
  const rowByKey = new Map(mergedRows.map(r => [r.queueKey, r]));
  const trackingRows = buildTrackingRows(workflowMap);
  const trackingByKey = new Map(trackingRows.map(r => [r.queueKey, r]));
  const activeUmk = getActiveUmkThreshold();

  const expiringCount = mergedRows.filter(r => r.sourceType === 'expiring_contract').length;
  const finalCount = mergedRows.filter(r => r.sourceType === 'final_interview').length;
  const draftedCount = mergedRows.filter(r => r.workflowStatus === 'drafted').length;
  const postedCount = trackingRows.length;

  let currentFilter = 'all';
  let currentQuery = '';
  let trackingQuery = '';

  const cardSelectorHtml = `
    <div class="drv-report-cards contracts-mode-cards" role="tablist" aria-label="Contracts views">
      <button type="button" role="tab" class="drv-report-card ${activeContractCard === 'draft' ? 'is-active' : ''}"
        aria-selected="${activeContractCard === 'draft'}" data-contracts-card="draft">
        <div class="drv-report-card-eyebrow">PKWT</div>
        <div class="drv-report-card-title">Draft PKWT</div>
        <div class="drv-report-card-meta">${mergedRows.length} data · ${draftedCount} drafted</div>
      </button>
      <button type="button" role="tab" class="drv-report-card ${activeContractCard === 'tracking' ? 'is-active' : ''}"
        aria-selected="${activeContractCard === 'tracking'}" data-contracts-card="tracking">
        <div class="drv-report-card-eyebrow">TRACKING MANUAL</div>
        <div class="drv-report-card-title">Tracking Kontrak</div>
        <div class="drv-report-card-meta">${postedCount} posted</div>
      </button>
    </div>
  `;

  const draftPanelHtml = `
    <section class="panel table-panel" id="contracts-draft-panel">
      <div class="table-toolbar contracts-toolbar">
        <div class="contracts-filter-tabs" role="tablist" aria-label="Filter contracts">
          <button type="button" class="contracts-tab is-active" data-contract-tab="all">All (${mergedRows.length})</button>
          <button type="button" class="contracts-tab" data-contract-tab="expiring">Expiring 2 Months (${expiringCount})</button>
          <button type="button" class="contracts-tab" data-contract-tab="final">Final Interview Passed (${finalCount})</button>
        </div>
        <div class="table-search">
          <input id="contract-search" type="search" placeholder="Search name / NIK / position…">
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>EMPLOYEE / CANDIDATE</th>
              <th>PRIORITY &amp; SOURCE</th>
              <th>POSITION &amp; DEPT</th>
              <th>CONTRACT PERIOD</th>
              <th>DOCUMENT PACKAGE</th>
              <th>STATUS</th>
              <th>ACTIONS</th>
            </tr>
          </thead>
          <tbody id="contract-rows"></tbody>
        </table>
      </div>
    </section>
  `;

  const trackingPanelHtml = `
    <section class="panel table-panel" id="contracts-tracking-panel">
      <div class="table-toolbar contracts-toolbar">
        <div class="table-search">
          <input id="contract-tracking-search" type="search" placeholder="Search No PKWT / NIK / Nama…">
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>NO PKWT</th>
              <th>NIK</th>
              <th>NAMA KARYAWAN</th>
              <th>STATUS DOKUMEN</th>
              <th>ACTIONS</th>
            </tr>
          </thead>
          <tbody id="contract-tracking-rows"></tbody>
        </table>
      </div>
    </section>
  `;

  content.innerHTML = header('Contracts', '', '<button class="btn btn-secondary" id="refresh-contracts">Refresh ↻</button>')
    + cardSelectorHtml
    + (activeContractCard === 'tracking' ? trackingPanelHtml : draftPanelHtml);

  $('#refresh-contracts')?.addEventListener('click', () => onRefresh());

  $$('[data-contracts-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextCard = btn.dataset.contractsCard === 'tracking' ? 'tracking' : 'draft';
      if (nextCard === activeContractCard) return;
      activeContractCard = nextCard;
      onRerender();
    });
  });

  if (activeContractCard === 'tracking') {
    const trackingRowHtml = item => `
      <tr>
        <td><b>${esc(item.contractNumber)}</b></td>
        <td>${esc(item.employeeNik || '—')}</td>
        <td>${esc(item.fullName || '—')}</td>
        <td>${renderDocStatusPills(item.docStatus)}</td>
        <td>
          <button type="button" class="btn btn-secondary btn-xs" data-edit-tracking="${esc(item.queueKey)}">Edit</button>
        </td>
      </tr>
    `;

    const applyTrackingFilter = () => {
      const filtered = trackingRows.filter(item => {
        if (!trackingQuery) return true;
        const hay = `${item.contractNumber} ${item.employeeNik} ${item.fullName}`.toLowerCase();
        return hay.includes(trackingQuery);
      });
      const tbody = $('#contract-tracking-rows');
      if (tbody) {
        renderChunkedRows(tbody, filtered, trackingRowHtml, {
          initialCount: 25,
          chunkSize: 40,
          emptyHtml: emptyRow(5, 'No posted PKWT contracts yet')
        });
      }
    };

    $('#contract-tracking-rows')?.addEventListener('click', async event => {
      const editBtn = event.target.closest('[data-edit-tracking]');
      if (!editBtn) return;
      const item = trackingByKey.get(editBtn.dataset.editTracking);
      if (!item) return;
      try {
        const { openContractTrackingModal } = await loadContractModalModule();
        openContractTrackingModal({
          item,
          onSave: async nextDocStatus => {
            await saveContractDocTracking(item.queueKey, nextDocStatus);
            say(`Status dokumen ${item.contractNumber} diperbarui.`);
            await onRerender();
          }
        });
      } catch (err) {
        say(formatAppError(err, 'Failed to open document tracking modal.'));
      }
    });

    $('#contract-tracking-search')?.addEventListener('input', debounce(event => {
      trackingQuery = event.target.value.trim().toLowerCase();
      applyTrackingFilter();
    }, 160));

    applyTrackingFilter();
    return;
  }

  const getContractSearch = row => {
    if (row._search !== undefined) return row._search;
    row._search = `${row.fullName} ${row.employeeNik} ${row.position} ${row.department} ${row.sourceBadge} ${row.contractNumber} ${getPkwtTypeLabel(row.pkwtType)} ${row.workflowStatus}`.toLowerCase();
    return row._search;
  };

  const contractRowHtml = row => {
    const pkg = getContractPackageInfo(row.salaryTier || '', row.salary, activeUmk, row.pkwtType);
    const periodText = row.contractStartDate && row.contractEndDate
      ? `${formatDmyDash(row.contractStartDate)} → ${formatDmyDash(row.contractEndDate)}`
      : (row.contractEndDate ? `Ends ${formatDmyDash(row.contractEndDate)}` : 'Pending start date');
    const urgencySub = row.workflowStatus === 'posted'
      ? (row.contractNumber || 'Posted')
      : (typeof row.daysRemaining === 'number'
        ? (row.daysRemaining < 0 ? `${Math.abs(row.daysRemaining)}d overdue` : `${row.daysRemaining}d remaining`)
        : 'New hire PKWT');
    const pkwtSubHtml = pkg.pkwtType === 'pkwt_harian_lepas'
      ? `<small class="table-subline">${esc(pkg.pkwtLabel)}</small>`
      : '';
    const packageBadge = `<span class="status-pill ${pkg.meetsUmk ? 'green' : 'gold'}">${esc(pkg.packageLabel)} (${pkg.documentCount} Doc${pkg.documentCount === 1 ? '' : 's'})</span>${pkwtSubHtml}`;

    const statusHtml = row.workflowStatus === 'posted'
      ? '<span class="status-pill green">Posted</span>'
      : (row.workflowStatus === 'drafted'
        ? '<span class="status-pill gold">Drafted</span>'
        : '<span class="subtle">—</span>');

    let actionsHtml = '';
    if (row.workflowStatus === 'drafted') {
      actionsHtml = `<div class="contracts-action-group">
        <button type="button" class="btn btn-secondary btn-xs" data-edit-pkwt="${esc(row.queueKey)}">Edit</button>
        <button type="button" class="btn btn-primary btn-xs" data-post-pkwt="${esc(row.queueKey)}">Post</button>
      </div>`;
    } else if (row.workflowStatus === 'posted') {
      actionsHtml = isRootAdmin
        ? `<button type="button" class="btn btn-secondary btn-xs contracts-unpost-btn" data-unpost-pkwt="${esc(row.queueKey)}">Unpost</button>`
        : '<span class="subtle">—</span>';
    } else {
      actionsHtml = `<button type="button" class="btn btn-primary btn-xs" data-configure-pkwt="${esc(row.queueKey)}">Configure PKWT</button>`;
    }

    const rowClickable = row.workflowStatus !== 'posted';
    return `<tr class="${row.priorityGroup === 1 ? 'contract-priority-row ' : ''}${rowClickable ? 'contract-row-clickable' : ''}" data-contract-row="${esc(row.queueKey)}">
      <td>
        <b>${esc(row.fullName)}</b>
        <small class="table-subline">${esc(row.employeeNik || 'No NIK assigned')}</small>
      </td>
      <td>
        <span class="status-pill ${esc(row.sourceTone)}">${esc(row.sourceBadge)}</span>
        <small class="table-subline">${esc(urgencySub)}</small>
      </td>
      <td>
        <b>${esc(row.position || '—')}</b>
        <small class="table-subline">${esc(row.department || 'No department')}</small>
      </td>
      <td data-sort-value="${esc(row.contractEndDate || row.contractStartDate || '')}">
        <span>${esc(periodText)}</span>
        ${row.contractNumber ? `<small class="table-subline">${esc(row.contractNumber)}</small>` : ''}
      </td>
      <td>${packageBadge}</td>
      <td>${statusHtml}</td>
      <td>${actionsHtml}</td>
    </tr>`;
  };

  const applyFilter = () => {
    const filtered = mergedRows.filter(row => {
      if (currentFilter === 'expiring' && row.sourceType !== 'expiring_contract') return false;
      if (currentFilter === 'final' && row.sourceType !== 'final_interview') return false;
      if (!currentQuery) return true;
      return getContractSearch(row).includes(currentQuery);
    });
    const tbody = $('#contract-rows');
    if (tbody) {
      renderChunkedRows(tbody, filtered, contractRowHtml, {
        initialCount: 25,
        chunkSize: 35,
        emptyHtml: emptyRow(7, 'No expiring contracts (2-month window) or Final Interview passed candidates')
      });
    }
  };

  $('#contract-rows')?.addEventListener('click', async event => {
    const postBtn = event.target.closest('[data-post-pkwt]');
    if (postBtn) {
      event.stopPropagation();
      const qKey = postBtn.dataset.postPkwt;
      const rec = rowByKey.get(qKey);
      if (!rec) return;
      try {
        const { openConfirmDialog } = await loadAdminModalsModule();
        const confirmed = await openConfirmDialog({
          title: 'Post PKWT',
          message: `Post ${rec.contractNumber || 'PKWT'} untuk ${rec.fullName}?`,
          confirmLabel: 'Post',
          cancelLabel: 'Cancel'
        });
        if (!confirmed) return;
        postBtn.disabled = true;
        postBtn.textContent = 'Posting…';
        await postContractWorkflowRecord(qKey);
        say(`PKWT ${rec.contractNumber || ''} (${rec.fullName}) Posted.`);
        await onRerender();
      } catch (err) {
        postBtn.disabled = false;
        postBtn.textContent = 'Post';
        say(formatAppError(err, 'Failed to post PKWT.'));
      }
      return;
    }

    const unpostBtn = event.target.closest('[data-unpost-pkwt]');
    if (unpostBtn) {
      event.stopPropagation();
      if (!isRootAdmin) return;
      const qKey = unpostBtn.dataset.unpostPkwt;
      const rec = rowByKey.get(qKey);
      if (!rec) return;
      try {
        const { openConfirmDialog } = await loadAdminModalsModule();
        const confirmed = await openConfirmDialog({
          title: 'Unpost PKWT',
          message: `Kembalikan ${rec.contractNumber || 'PKWT'} (${rec.fullName}) ke status Drafted?`,
          confirmLabel: 'Unpost',
          cancelLabel: 'Cancel',
          danger: true
        });
        if (!confirmed) return;
        unpostBtn.disabled = true;
        unpostBtn.textContent = 'Unposting…';
        await unpostContractWorkflowRecord(qKey);
        say(`PKWT ${rec.contractNumber || ''} (${rec.fullName}) dikembalikan ke Drafted.`);
        await onRerender();
      } catch (err) {
        unpostBtn.disabled = false;
        unpostBtn.textContent = 'Unpost';
        say(formatAppError(err, 'Failed to unpost PKWT.'));
      }
      return;
    }

    const editBtn = event.target.closest('[data-edit-pkwt]');
    if (editBtn) {
      event.stopPropagation();
      const rec = rowByKey.get(editBtn.dataset.editPkwt);
      if (rec) openPkwtForRecord(rec, rec.workflowRecord || null);
      return;
    }

    const cfgBtn = event.target.closest('[data-configure-pkwt]');
    if (cfgBtn) {
      event.stopPropagation();
      const rec = rowByKey.get(cfgBtn.dataset.configurePkwt);
      if (rec) openPkwtForRecord(rec, rec.workflowRecord || null);
      return;
    }

    const tr = event.target.closest('tr[data-contract-row]');
    if (tr) {
      const rec = rowByKey.get(tr.dataset.contractRow);
      if (rec && rec.workflowStatus !== 'posted') {
        openPkwtForRecord(rec, rec.workflowRecord || null);
      }
    }
  });

  $$('[data-contract-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      currentFilter = tab.dataset.contractTab || 'all';
      $$('[data-contract-tab]').forEach(t => t.classList.toggle('is-active', t === tab));
      applyFilter();
    });
  });

  $('#contract-search')?.addEventListener('input', debounce(event => {
    currentQuery = event.target.value.trim().toLowerCase();
    applyFilter();
  }, 160));

  applyFilter();
}
