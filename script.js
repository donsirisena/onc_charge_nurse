/* Oncology Charge Nurse Dashboard
 * Compact layout: Patient/MRN combined, expandable notes,
 * single highlight palette. Notes are persisted in the
* CUST_ONC_NURSE_NOTES_V2 database table via CCL.
 */
(function () {
  'use strict';
  const CONFIG = {
    cclProgram: 'mrd_onc_charge_nurse_mpage:group1',
    notesGetProgram: 'mrd_onc_nurse_notes_get:group1',
    notesSaveProgram: 'mrd_onc_nurse_notes_save:group1',
    assignmentGetProgram: 'mrd_onc_charge_assign_get:group1',
    assignmentSaveProgram: 'mrd_onc_charge_assign_save:group1',
    adminReleaseProgram: 'mrd_onc_admin_release:group1',
    accessProgram: 'mrd_onc_charge_nurse_access:group1',
    pendingProgram: 'mrd_onc_nurse_notes_pending:group1',
    bloodSummaryProgram: 'mrd_onc_charge_nurse_bloodwork:group1',
    bloodDetailProgram: 'mrd_onc_charge_nurse_lab_detai:group1',
    readOnly: true, // Fail closed until CCL confirms editing access.
    autoRefreshMs: 180000,
    cclDateFormat: 'MM/DD/YYYY',
    forceDemo: false,
    navigation: {
      chartApplication: 'PowerChart.exe',
      chartArguments: function (a) {
        return '/PERSONID=' + a.personId + ' /ENCNTRID=' + a.encntrId;
      }
    }
  };
  // MD-GPT ✦ Central physician roster. Set active:false when a physician leaves.
  const ONCOLOGY_PHYSICIANS = [
    { id: 564826, name: 'Vivian Glenns', initials: 'VG', color: '#8B5CF6', active: true },
    { id: 1253867, name: 'Jeffrey Silverman', initials: 'JS', color: '#64748B', active: true },
    { id: 1883690, name: 'Daryl Roitman', initials: 'DRo', color: '#F59E0B', active: true },
    { id: 4316564, name: 'Paula Fishman', initials: 'PF', color: '#14B8A6', active: true },
    { id: 5034233, name: 'Daniel Robson', initials: 'DRb', color: '#22C55E', active: true },
    { id: 5809916, name: 'Kathryn Towns', initials: 'KT', color: '#EC4899', active: true },
    { id: 6130289, name: 'Sarah Ingber', initials: 'SI', color: '#CA8A04', active: true },
    { id: 6503977, name: 'Joanne Yu', initials: 'JY', color: '#3B82F6', active: true },
    { id: 9168257, name: 'Jeffrey Myers', initials: 'JM', color: '#EF4444', active: true }
  ];
  const activePhysicians = () => ONCOLOGY_PHYSICIANS.filter(p => p.active);

  const isAdmin = () => state.accessChecked && state.accessLevel === 'ADMIN';
  const canViewAll = () => isAdmin() && state.canViewAll;
  const $ = id => document.getElementById(id);
  const state = {
    appointments: [],
    accessLevel: 'READ_ONLY',
    accessChecked: false,
    canViewAll: false,
    canReleaseAny: false,
    userId: 0,
    userName: '',
    selectedPhysicians: new Set(),
    assignments: new Map(),
    assignmentDate: '',
    assignmentRefresh: null,
    assignmentSaving: false,
    assignmentLoadError: '',
    assignmentSaveError: '',
    search: '',
    date: '',
    collapsed: new Set(),
    edits: new Map(),
    saved: new Map(),
    saving: new Set(),
    notesLoaded: false,
    notesError: false,
    loadVersion: 0,
    demo: false,
    loading: false,
    pending: [],
    pendingLoading: false,
    pendingError: '',
    pendingClearing: new Set(),
    pendingRefresh: null,
    pendingRows: [],
    pendingCollapsed: new Set(),
    bloodPatients: new Set(),
    bloodSummaryAvailable: false,
    bloodPatient: null,
    bloodRequestVersion: 0
  };
  const excludedTypes = new Set([
    'Chemo Clinic Lab Visit',
    'Chemo Clinic Pharm Counselling',
    'Chemo Clinic Pharm Counselling Virtual',
    'Chemo Clinic Nurse Assess Visit',
    'Chemo Clinic Nurse Assess Visit Virtual',
    'Chemo Clinic MD Visit F/U',
    'Chemo Clinic MD Visit NP Satellite',
    'Chemo Clinic MD Visit F/U Satellite'
  ]);
  const demoAppointments = [
    {
      schedEventId: 901001, personId: 101, encntrId: 201,
      schApptId: 301, ptName: 'SAMPLE, PATIENT A',
      mrn: 'DEMO001', apptDttm: '2026-OCT-09 08:30',
      apptType: 'Chemo Clinic Infusion Visit',
      apptStatus: 'Confirmed',
      attending: 'Glenns, Vivian', attendingPersonId: 501,
      pplanName: 'ONCP BR KADC Q21D Cycle 1',
      regimenName: 'ONCP BR KADC Q21D',
      dot: 'Day 1', resource: 'Chair 1'
    },
    {
      schedEventId: 901002, personId: 102, encntrId: 202,
      schApptId: 302, ptName: 'SAMPLE, PATIENT B',
      mrn: 'DEMO002', apptDttm: '2026-OCT-09 09:15',
      apptType: 'Chemo Clinic Infusion Visit',
      apptStatus: 'Confirmed',
      attending: 'Glenns, Vivian', attendingPersonId: 501,
      pplanName: '', regimenName: '',
      dot: '', resource: 'Chair 2'
    },
    {
      schedEventId: 901003, personId: 103, encntrId: 203,
      schApptId: 303, ptName: 'SAMPLE, PATIENT C',
      mrn: 'DEMO003', apptDttm: '2026-OCT-09 10:30',
      apptType: 'Chemo Clinic Injection Visit',
      apptStatus: 'Confirmed',
      attending: 'Glenns, Vivian', attendingPersonId: 501,
      pplanName: 'ONCP BR GOSE Q28D',
      regimenName: '', dot: 'Day 1', resource: 'Chair 3'
    },
    {
      schedEventId: 901004, personId: 104, encntrId: 204,
      schApptId: 304, ptName: 'SAMPLE, PATIENT D',
      mrn: 'DEMO004', apptDttm: '2026-OCT-09 11:45',
      apptType: 'Chemo Clinic Oral Treatment Visit',
      apptStatus: 'Confirmed',
      attending: 'Other, Physician', attendingPersonId: 502,
      pplanName: 'Oral treatment plan',
      regimenName: '', dot: 'Day 1', resource: ''
    }
  ];
  function esc(v) {
    return String(v == null ? '' : v).replace(
      /[&<>"']/g,
      c => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[c])
    );
  }
  function todayLocal() {
    const d = new Date();
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0')
    ].join('-');
  }
  function formatPromptDate(iso) {
    const months = [
      'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
      'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
    ];
    const parts = iso.split('-');
    return parts[2] + '-' +
      months[Number(parts[1]) - 1] + '-' + parts[0];
  }
  function displayDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(
      'en-CA',
      {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }
    );
  }
  function dateFromAppointment(a) {
    const m = String(a.apptDttm || '').match(
      /^(\d{4})-([A-Za-z]{3})-(\d{2})/
    );
    if (!m) return '';
    const months = [
      'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
      'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
    ];
    return m[1] + '-' +
      String(months.indexOf(m[2].toUpperCase()) + 1).padStart(2, '0') +
      '-' + m[3];
  }
  function timeOf(a) {
    const m = String(a.apptDttm || '').match(/\b(\d{2}:\d{2})\b/);
    return m ? m[1] : '—';
  }
  let noticeTimeout;
  function notice(message, error, timeout) {
    clearTimeout(noticeTimeout);
    if (timeout) noticeTimeout = setTimeout(() => notice(''), timeout);
    const n = $('notice');
    n.textContent = message;
    n.className = 'notice' +
      (message ? ' visible' : '') +
      (error ? ' error' : '');
  }
  function normalized(raw) {
    const x = {};
    Object.keys(raw || {}).forEach(k => {
      x[
        k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
          .replace(/^([A-Z])/, c => c.toLowerCase())
      ] = raw[k];
    });
    return {
      ...x,
      schedEventId: Number(x.schedEventId || 0),
      personId: Number(x.personId || 0),
      encntrId: Number(x.encntrId || 0),
      attendingPersonId: Number(x.attendingPersonId || 0),
      ptName: String(x.ptName || ''),
      mrn: String(x.mrn || ''),
      attending: String(x.attending || 'Unassigned attending'),
      apptType: String(x.apptType || 'Other'),
      apptDttm: String(x.apptDttm || ''),
      pplanName: String(x.pplanName || ''),
      regimenName: String(x.regimenName || ''),
      dot: String(x.dot || ''),
      resource: String(x.resource || ''),
      hospitalStatus: String(x.hospitalStatus || ''),
      hospitalUnit: String(x.hospitalUnit || ''),
      hospitalEncntrId: Number(x.hospitalEncntrId || 0)
    };
  }
  function parseReply(text) {
    let data = JSON.parse(text);
    if (typeof data === 'string') data = JSON.parse(data);
    const root = data.REPLY || data.reply || data;
    let list = root.LIST || root.list || [];
    if (list && !Array.isArray(list)) {
      list = list.APPOINTMENT ||
        list.appointment || list.ITEM || list.item || [list];
    }
    if (!Array.isArray(list)) {
      throw new Error('Unexpected CCL reply: LIST is not an array');
    }
    return list.map(normalized).filter(
      a => a.schedEventId && (canViewAll() || !excludedTypes.has(a.apptType))
    );
  }
  function getCclRequest() {
    try {
      if (typeof window.XMLCclRequest === 'function') {
        return new window.XMLCclRequest();
      }
    } catch (e) {}
    try {
      if (window.external &&
          typeof window.external.DiscernObjectFactory === 'function') {
        return window.external.DiscernObjectFactory('XMLCCLREQUEST');
      }
    } catch (e) {}
    return null;
  }
  function fetchCcl(date) {
    return new Promise((resolve, reject) => {
      const request = getCclRequest();
      if (!request) {
        return reject(new Error(
          'XMLCCLREQUEST is unavailable outside PowerChart'
        ));
      }
      const d = formatPromptDate(date);
      const args = '^MINE^,^' + d + '^,^' + d + ' 23:59:59' + '^';
      try {
        request.onreadystatechange = function () {
          if (request.readyState !== 4) return;
          const status = Number(request.status || 0);
          if (status && status !== 200) {
            return reject(new Error(
              'CCL request returned status ' + status
            ));
          }
          try {
            resolve(parseReply(request.responseText || ''));
          } catch (e) {
            reject(new Error(
              'Unable to parse CCL JSON: ' + e.message
            ));
          }
        };
        request.open('GET', CONFIG.cclProgram, true);
        request.send(args);
      } catch (e) {
        reject(e);
      }
    });
  }
  // CCL strings are delimited with ^. Reject the delimiter rather than
  // allowing a comment to change the positional parameter list.
  function cclString(value) {
    const str = String(value == null ? '' : value);
    if (str.includes('^')) throw new Error('The ^ character is not supported in nurse comments.');
    return '^' + str + '^';
  }
  function cclCall(program, args, timeoutMs) {
    let timer;
    return new Promise((resolve, reject) => {
      const request = getCclRequest();
      if (!request) return reject(new Error('XMLCCLREQUEST unavailable'));
      try {
        request.onreadystatechange = function () {
          if (request.readyState !== 4) return;
          const status = Number(request.status || 0);
          if (status && status !== 200) {
            return reject(new Error('CCL request status ' + status));
          }
          try {
            let result = JSON.parse(request.responseText || '');
            if (typeof result === 'string') result = JSON.parse(result);
            resolve(result.REPLY || result.reply || result);
          } catch (error) { reject(error); }
        };
        request.open('GET', program, true);
        if (timeoutMs) timer = setTimeout(() => reject(new Error('CCL request timed out')), timeoutMs);
        request.send(args);
      } catch (error) { reject(error); }
    }).finally(() => clearTimeout(timer));
  }
  function personnelKey(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? String(id) : '';
  }

  function assignmentsCurrent() {
    return state.assignmentDate === todayLocal() && !state.assignmentLoadError;
  }

  function samePhysicians(first, second) {
    return first.size === second.size && [...first].every(id => second.has(id));
  }

  async function refreshAssignments(afterSave = false) {
    if (state.assignmentRefresh) return state.assignmentRefresh;
    if (!state.accessChecked || (state.assignmentSaving && !afterSave)) return;

    let selectionChanged = false;
    state.assignmentRefresh = (async () => {
      try {
        let date, root;
        do {
          date = todayLocal();
          root = await cclCall(CONFIG.assignmentGetProgram, '^MINE^', 30000);
        } while (date !== todayLocal());

        const { assignments: lowerRows = [], ASSIGNMENTS: rows = lowerRows } = root;
        const rawCount = root.QUAL ?? root.qual;
        const count = typeof rawCount === 'string' && /^\d+$/.test(rawCount) ? Number(rawCount) : rawCount;
        if (!Array.isArray(rows) || count !== rows.length) {
          throw new Error('Unexpected physician assignment response');
        }
        const assignments = new Map();
        const selected = new Set();
        const nurseId = personnelKey(state.userId);
        for (const row of rows) {
          const id = personnelKey(row.PHYSICIAN_ID ?? row.physician_id);
          const owner = personnelKey(row.NURSE_PRSNL_ID ?? row.nurse_prsnl_id);
          if (!id || !owner || assignments.has(id)) {
            throw new Error('Invalid physician assignment record');
          }
          assignments.set(id, { owner, name: String(row.NURSE_NAME ?? row.nurse_name ?? '').trim() });
          if (owner === nurseId) selected.add(id);
        }

        selectionChanged = state.assignmentDate !== date ||
          !samePhysicians(selected, state.selectedPhysicians);
        state.assignments = assignments;
        state.selectedPhysicians = selected;
        state.assignmentDate = date;
        state.assignmentLoadError = '';
      } catch (error) {
        selectionChanged = !!state.assignmentDate;
        state.assignments.clear();
        state.selectedPhysicians.clear();
        state.assignmentDate = '';
        state.assignmentLoadError = 'Unable to load physician assignments: ' + error.message;
      }
    })().finally(() => {
      state.assignmentRefresh = null;
      renderPhysicianSelector();
      renderAssignmentBanner();
      if (selectionChanged) render();
      syncPending();
    });
    renderPhysicianSelector();
    syncPending();
    return state.assignmentRefresh;
  }

  async function changeAssignments(ids, action) {
    if (state.assignmentSaving || state.assignmentRefresh || CONFIG.readOnly ||
        !personnelKey(state.userId) || !assignmentsCurrent()) {
      renderPhysicianSelector();
      if (state.accessChecked && !assignmentsCurrent() && !state.assignmentSaving) refreshAssignments();
      return;
    }

    state.assignmentSaving = true;
    syncPending();
    state.assignmentSaveError = '';
    const date = state.assignmentDate;
    renderPhysicianSelector();
    try {
      for (const id of ids) {
        if (!assignmentsCurrent() || state.assignmentDate !== date) break;
        const eligible = action === 'ASSIGN' ? !state.assignments.has(id) : state.selectedPhysicians.has(id);
        if (!eligible) continue;
        try {
          const root = await cclCall(
            CONFIG.assignmentSaveProgram, '^MINE^,' + id + ',' + cclString(action), 30000
          );
          if (Number(root.SUCCESS ?? root.success) !== 1) {
            throw new Error(root.MESSAGE ?? root.message ?? 'Unable to save physician assignment.');
          }
        } catch (error) {
          state.assignmentSaveError = error.message;
          renderPhysicianSelector();
        }
        await refreshAssignments(true);
        if (state.assignmentSaveError) break;
      }
      if (date !== todayLocal() && !assignmentsCurrent()) await refreshAssignments(true);
    } finally {
      state.assignmentSaving = false;
      renderPhysicianSelector();
      syncPending();
    }
  }

  async function releaseAdminAssignment(id) {
    if (!isAdmin() || !state.canReleaseAny || state.assignmentSaving ||
        state.assignmentRefresh || !assignmentsCurrent()) return;

    const physician = activePhysicians().find(p => String(p.id) === id);
    const assignment = state.assignments.get(id);
    if (!physician || !assignment) return;

    const nurse = assignmentNurseName(assignment);
    if (!window.confirm('Release the assignment for ' + physician.name +
        ' from ' + nurse + '?')) return;

    state.assignmentSaving = true;
    state.assignmentSaveError = '';
    renderPhysicianSelector();
    syncPending();
    try {
      let released = false;
      try {
        const root = await cclCall(CONFIG.adminReleaseProgram, '^MINE^,' + id, 30000);
        if (Number(root.SUCCESS ?? root.success) !== 1) {
          throw new Error(root.MESSAGE || root.message || 'Release was unsuccessful.');
        }
        if (personnelKey(root.PHYSICIAN_ID ?? root.physician_id) !== id) {
          throw new Error('CCL did not confirm the requested physician.');
        }
        released = true;
      } catch (error) {
        state.assignmentSaveError = 'Unable to confirm release: ' + error.message;
      }
      await refreshAssignments(true);
      if (released) {
        render();
        load();
      }
    } finally {
      state.assignmentSaving = false;
      renderPhysicianSelector();
      syncPending();
    }
  }

  function assignmentNurseName(assignment) {
    return assignment.name || 'Nurse ID ' + assignment.owner;
  }

  // The UI is read-only until the Cerner authorization CCL succeeds.
  // The Save CCL independently enforces authorization on the server.
  function showAccessStatus() {
    let badge = $('chargeNurseAccessStatus');
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'chargeNurseAccessStatus';
      badge.setAttribute('role', 'status');
      badge.style.cssText = 'display:inline-block;margin-left:10px;padding:3px 9px;border-radius:12px;font-size:11px;font-weight:600;white-space:nowrap;';
      const anchor = $('lastUpdated');
      if (anchor && anchor.parentNode) anchor.parentNode.appendChild(badge);
      else document.body.insertBefore(badge, document.body.firstChild);
    }
    const allowed = !CONFIG.readOnly;
    badge.textContent = !state.accessChecked ? 'Checking access…' :
      canViewAll() ? 'CI Admin · View All' : isAdmin() ? 'CI Admin · Read-only' :
      allowed ? 'Charge Nurse · Edit' : 'Read-only';
    badge.classList.toggle('admin-access', canViewAll());
    badge.classList.toggle('editor-access', allowed);
    badge.title = allowed ? 'Authorized to edit nurse comments and highlights' :
      'Nurse comments and highlights are view-only';
  }

  async function loadAccess() {
    // Never trust a previous session or a failed access lookup.
    CONFIG.readOnly = true;
    state.accessLevel = 'READ_ONLY';
    state.accessChecked = false;
    state.canViewAll = false;
    state.canReleaseAny = false;
    state.userId = 0;
    state.userName = '';
    renderPhysicianSelector();
    renderAssignmentBanner();
    closePalette();
    showAccessStatus();
    renderPending();
    try {
      const root = await cclCall(CONFIG.accessProgram, '^MINE^', 30000);
      const granted = value => value === 1 || value === '1';
      const adminFlag = granted(root.IS_ADMIN ?? root.is_admin);
      const adminLevel = String(root.ACCESS_LEVEL ?? root.access_level ?? '').trim().toUpperCase() === 'ADMIN';
      const admin = adminFlag && adminLevel;
      const canEdit = !adminFlag && !adminLevel && granted(root.CAN_EDIT ?? root.can_edit);
      state.userId = Number(root.USER_ID ?? root.user_id ?? 0);
      state.userName = String(root.USER_NAME ?? root.user_name ?? '').trim();
      CONFIG.readOnly = !canEdit;
      state.accessLevel = admin ? 'ADMIN' : canEdit ? 'EDITOR' : 'READ_ONLY';
      state.canViewAll = admin && granted(root.CAN_VIEW_ALL ?? root.can_view_all);
      state.canReleaseAny = admin && granted(root.CAN_RELEASE_ANY ?? root.can_release_any);
    } catch (error) {
      CONFIG.readOnly = true;
      state.accessLevel = 'READ_ONLY';
      state.userId = 0;
      state.userName = '';
      // Do not grant access when CCL is unavailable or returns malformed JSON.
      notice('Access verification unavailable. Dashboard is read-only.', true);
    } finally {
      state.accessChecked = true;
      if (CONFIG.readOnly) {
        // Remove any local edits when authorization is absent.
        state.edits = new Map([...state.saved].map(([id, note]) => [id, { ...note }]));
      }
      showAccessStatus();
      renderPhysicianSelector();
      renderAssignmentBanner();
      renderPending();
      if (state.date) render();
    }
  }

  // Blood results are fetched on demand; no results are stored in notes.
  async function loadBloodSummary(appointments, version) {
    const patients = new Set();
    try {
      // Pass distinct patient:encounter pairs required by the summary CCL.
      const pairs = [...new Set(appointments
        .filter(a => Number.isSafeInteger(a.personId) && a.personId > 0 &&
                     Number.isSafeInteger(a.encntrId) && a.encntrId > 0)
        .map(a => a.personId + ':' + a.encntrId))];
      if (!pairs.length) {
        if (version === state.loadVersion) {
          state.bloodPatients = new Set();
          state.bloodSummaryAvailable = true;
          render();
        }
        return;
      }
      const responses = [];
      for (let i = 0; i < pairs.length; i += 200) {
        const root = await cclCall(CONFIG.bloodSummaryProgram,
          '^MINE^,' + cclString(pairs.slice(i, i + 200).join(',')));
        responses.push(root);
      }
      const rows = responses.flatMap(root => {
        const list = root.PATIENTS || root.patients || [];
        if (!Array.isArray(list)) throw new Error('Unexpected blood summary reply');
        return list;
      });
      rows.forEach(r => {
        const person = Number(r.PERSON_ID ?? r.person_id ?? 0);
        const encounter = Number(r.ENCNTR_ID ?? r.encntr_id ?? 0);
        if (Number(r.RESULT_COUNT ?? r.result_count ?? 0) > 0) {
          patients.add(person + ':' + encounter);
        }
      });
      if (version !== state.loadVersion) return;
      state.bloodPatients = patients;
      state.bloodSummaryAvailable = true;
    } catch (_) {
      if (version !== state.loadVersion) return;
      state.bloodPatients = new Set();
      state.bloodSummaryAvailable = false;
      // Blood summary errors must not block appointments or nurse notes.
    }
    render();
  }

  function closeBloodDialog() {
    state.bloodRequestVersion++;
    $('bloodResultsDialog').close();
    state.bloodPatient = null;
  }

  async function loadBloodDetails() {
    const a = state.bloodPatient;
    if (!a) return;
    const version = ++state.bloodRequestVersion;
    const noticeEl = $('bloodResultsNotice');
    const body = $('bloodResultsBody');
    body.innerHTML = '';
    noticeEl.textContent = 'Loading verified blood results…';
    $('refreshBloodResults').disabled = true;
    try {
      const args = '^MINE^,' + String(a.personId) + ',' + String(a.encntrId);
      const root = await cclCall(CONFIG.bloodDetailProgram, args);
      if (version !== state.bloodRequestVersion) return;
      const rows = root.RESULTS || root.results || [];
      if (!Array.isArray(rows)) throw new Error('Unexpected blood details reply');
      noticeEl.textContent = rows.length ? rows.length + ' verified numeric results' : 'No verified numeric results found.';
      body.innerHTML = rows.map(r => {
        const test = r.TEST_NAME ?? r.test_name ?? '';
        const value = r.RESULT_VAL ?? r.result_val ?? '';
        const units = r.RESULT_UNITS ?? r.result_units ?? '';
        const verified = r.VERIFIED_DT_TM ?? r.verified_dt_tm ?? '';
        return '<tr><td>' + esc(test) + '</td><td>' + esc(value) +
          '</td><td>' + esc(units) + '</td><td>' + esc(verified) + '</td></tr>';
      }).join('');
    } catch (error) {
      if (version !== state.bloodRequestVersion) return;
      noticeEl.textContent = 'Unable to load blood results: ' + error.message;
    } finally {
      if (version === state.bloodRequestVersion) $('refreshBloodResults').disabled = false;
    }
  }

  function openBloodDialog(a) {
    if (!a || !a.personId || !a.encntrId) return;
    state.bloodPatient = a;
    $('bloodPatientName').textContent = a.ptName;
    $('bloodPatientMRN').textContent = 'MRN: ' + a.mrn;
    if (!$('bloodResultsDialog').open) $('bloodResultsDialog').showModal();
    loadBloodDetails();
  }

  function pendingAttendingId(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return '';
    return personnelKey(value);
  }

  function pendingAssignmentError() {
    if (canViewAll()) return '';
    if (!personnelKey(state.userId)) return 'Logged-in personnel ID unavailable.';
    if (!assignmentsCurrent()) {
      return state.assignmentLoadError || 'Unable to verify current physician assignments.';
    }
    return '';
  }

  function pendingIsLoading() {
    return state.pendingLoading ||
      (!canViewAll() && (state.assignmentRefresh !== null || state.assignmentSaving));
  }

  function matchesPendingScope(row) {
    return canViewAll() || state.selectedPhysicians.has(row.attendingPersonId);
  }

  function syncPending() {
    const loading = pendingIsLoading();
    state.pending = loading || state.pendingError || pendingAssignmentError()
      ? []
      : state.pendingRows.filter(matchesPendingScope);
    $('pendingCount').textContent = loading ? 'Loading…' : String(state.pending.length);
    renderPending();
  }

  function loadPending() {
    if (state.pendingRefresh) return state.pendingRefresh;
    if (!state.accessChecked || state.pendingClearing.size) return;
    state.pendingLoading = true;
    state.pendingError = '';
    syncPending();

    state.pendingRefresh = (async () => {
      try {
        if (!canViewAll()) {
          await refreshAssignments();
          if (pendingAssignmentError() || state.assignmentSaving) return;
        }
        const root = await cclCall(CONFIG.pendingProgram, '^MINE^', 30000);
        const rows = root.PENDING ?? root.pending ?? [];
        if (!Array.isArray(rows)) throw new Error('Unexpected pending comments reply');
        state.pendingRows = rows.filter(r => String(r.NURSE_NOTE || r.nurse_note || '').trim())
          .map(r => ({
            schedEventId: Number(r.SCH_EVENT_ID || r.sch_event_id || 0),
            personId: Number(r.PERSON_ID || r.person_id || 0),
            encntrId: Number(r.ENCNTR_ID || r.encntr_id || 0),
            ptName: String(r.PATIENT_NAME || r.patient_name || ''),
            mrn: String(r.MRN || r.mrn || ''),
            apptDate: String(r.APPT_DATE || r.appt_date || ''),
            note: String(r.NURSE_NOTE || r.nurse_note || ''),
            highlight: String(r.HIGHLIGHT || r.highlight || '').toLowerCase(),
            status: String(r.SCH_STATE || r.sch_state || ''),
            attending: String(r.ATTENDING || r.attending || 'Unassigned attending'),
            attendingPersonId: pendingAttendingId(r.ATTENDING_PERSON_ID ?? r.attending_person_id)
          }))
          .filter(r => r.schedEventId > 0 && r.personId > 0 && r.encntrId > 0);
      } catch (error) {
        state.pendingRows = [];
        state.pendingError = error.message;
      }
    })().finally(() => {
      state.pendingRefresh = null;
      state.pendingLoading = false;
      syncPending();
    });
    return state.pendingRefresh;
  }

  function findPending(id) {
    if (pendingIsLoading() || pendingAssignmentError()) return;
    return state.pending.find(row =>
      String(row.schedEventId) === String(id) && matchesPendingScope(row));
  }

  function renderPending() {
  const list = $('pendingCommentsList');
  if (!list) return;

  const loading = pendingIsLoading();
  list.setAttribute('aria-busy', String(loading));
  if (loading) {
    list.innerHTML = '<p class="muted">Loading pending comments…</p>';
    return;
  }

  const error = pendingAssignmentError() || state.pendingError;
  if (error) {
    list.innerHTML =
      '<p class="pending-error">Unable to load pending comments: ' +
      esc(error) + '</p>';
    return;
  }

  if (!canViewAll() && !state.selectedPhysicians.size) {
    list.innerHTML = '<p class="muted">No physicians are currently assigned to you.</p>';
    return;
  }

  if (!state.pending.length) {
    list.innerHTML = canViewAll()
      ? '<p class="muted">No pending nurse comments.</p>'
      : '<p class="muted">No pending comments for your assigned physicians.</p>';
    return;
  }

  // Group pending comments by attending physician.
  const groups = new Map();

  state.pending.forEach(r => {
    const name = r.attending || 'Unassigned attending';
    const key = r.attendingPersonId;

    if (!groups.has(key)) {
      groups.set(key, {
        name: name,
        items: []
      });
    }

    groups.get(key).items.push(r);
  });

  // Sort attending groups alphabetically.
  const sortedGroups = [...groups.entries()].sort(
    (a, b) => a[1].name.localeCompare(b[1].name)
  );

  list.innerHTML = sortedGroups.map(([key, group]) => {
    const collapsed = state.pendingCollapsed.has(key);

    // Most recent appointment first within each attending.
    const items = [...group.items].sort(
      (a, b) => b.apptDate.localeCompare(a.apptDate)
    );

    return `
      <section class="pending-attending-group">

        <button
          type="button"
          class="pending-attending-heading"
          data-pending-toggle="${esc(key)}"
          aria-expanded="${!collapsed}"
          style="width:100%;display:flex;justify-content:space-between;
                 align-items:center;padding:10px 12px;
                 margin:8px 0;background:#e6edf5;
                 border:1px solid #cbd6e3;border-radius:5px;
                 color:#1d3d5c;font-weight:600;text-align:left;
                 cursor:pointer;"
        >
          <span>
            ${collapsed ? '▸' : '▾'}
            ${esc(group.name)}
          </span>

          <span>
            ${items.length}
            ${items.length === 1 ? 'comment' : 'comments'}
          </span>
        </button>

        ${collapsed ? '' : `
          <div class="pending-attending-items">
            ${items.map(r => {
              const id = esc(r.schedEventId);
              const busy = state.pendingClearing.has(
                String(r.schedEventId)
              );

              return `
                <article class="pending-comment-item">
                  <div class="pending-comment-heading">

                    <div class="pending-comment-identity">
                      <strong>
                        ${esc(r.ptName || 'Patient')}
                      </strong>

                      <span class="pending-comment-meta">
                        MRN: ${esc(r.mrn)}
                        · ${esc(r.status)}
                      </span>
                    </div>

                    <span class="pending-comment-date">
                      ${esc(r.apptDate)}
                    </span>

                    <div class="pending-comment-actions">
                      <button
                        type="button"
                        class="secondary"
                        data-pending-chart="${id}"
                      >
                        Open Chart
                      </button>

                      ${CONFIG.readOnly ? '' : `
                        <button
                          type="button"
                          class="secondary"
                          data-pending-clear="${id}"
                          ${busy ? 'disabled' : ''}
                        >
                          ${busy ? 'Clearing…' : 'Clear Comment'}
                        </button>
                      `}
                    </div>

                  </div>

                 <p class="pending-comment-text">${esc(r.note)}</p>
                </article>
              `;
            }).join('')}
          </div>
        `}

      </section>
    `;
  }).join('');
}
  async function clearPending(id) {
    if (CONFIG.readOnly || state.pendingClearing.has(String(id))) return;
    const r = findPending(id);
    if (!r) return;
    const current = findAppointment(id);
    if (current && isDirty(current)) {
      window.alert('This appointment has unsaved changes on the dashboard. Save or discard those changes before clearing its pending comment.');
      return;
    }
    if (!window.confirm(
  'Clear and archive the pending comment for ' + r.ptName +
  '? The comment and highlight will be removed from the active dashboard.'
    )) return;
    state.pendingClearing.add(String(id));
    let cleared = false;
    renderPending();
    try {
      await refreshAssignments();
      if (CONFIG.readOnly || !findPending(id)) return;
      const args = '^MINE^,' + [
        String(r.schedEventId),
        String(r.personId),
        String(r.encntrId),
        cclString(''),
        cclString(r.highlight),
        cclString('CLEAR')
      ].join(',');
      const result = await cclCall(CONFIG.notesSaveProgram, args);
      if (Number(result.SUCCESS ?? result.success) !== 1 ||
          Number(result.SCH_EVENT_ID ?? result.sch_event_id) !== r.schedEventId) {
        throw new Error(String(result.MESSAGE || result.message || 'Save not confirmed'));
      }
      // The server confirmed the save; update matching on-screen appointment.
      if (current && current.personId === r.personId && current.encntrId === r.encntrId) {
        const saved = { note: '', highlight: '' };
        state.saved.set(String(id), saved);
        state.edits.set(String(id), { ...saved });
        render();
      }
      state.pendingRows = state.pendingRows.filter(item => String(item.schedEventId) !== String(id));
      syncPending();
      notice('Pending comment resolved and archived.');
      cleared = true;
    } catch (error) {
      window.alert('Unable to clear comment: ' + error.message + '. The comment remains pending.');
    } finally {
      state.pendingClearing.delete(String(id));
      renderPending();
      if (cleared) loadPending();
    }
  }
  function savedFor(a) {
    return state.saved.get(String(a.schedEventId)) || { note: '', highlight: '' };
  }
  function isDirty(a) {
    const edit = editsFor(a);
    const saved = savedFor(a);
    return edit.note !== saved.note || edit.highlight !== saved.highlight;
  }
  function hasUnsaved() {
    return state.appointments.some(a => isDirty(a));
  }
  function updateSaveControls(id) {
    const a = findAppointment(id);
    if (!a) return;
    const dirty = isDirty(a);
    const saving = state.saving.has(String(id));
    const button = Array.from($('appointmentGroups').querySelectorAll('[data-save]'))
      .find(b => b.dataset.save === String(id));
    if (button) {
      button.disabled = !dirty || saving || CONFIG.readOnly || !state.notesLoaded;
      button.textContent = saving ? 'Saving…' : 'Save';
    }
    const discard = Array.from($('appointmentGroups').querySelectorAll('[data-discard]'))
      .find(b => b.dataset.discard === String(id));
    if (discard) {
      discard.disabled = !dirty || saving || CONFIG.readOnly || !state.notesLoaded;
    }
    const status = Array.from($('appointmentGroups').querySelectorAll('[data-save-status]'))
      .find(el => el.dataset.saveStatus === String(id));
    if (status) {
  const hasSavedContent = Boolean(
    savedFor(a).note || savedFor(a).highlight
  );
  status.textContent = saving
    ? 'Saving…'
    : dirty
      ? 'Unsaved'
      : hasSavedContent
        ? '✓ Saved'
        : '';
  status.classList.toggle(
    'is-saved',
    !dirty && !saving && hasSavedContent
  );
  status.classList.toggle(
    'is-unsaved',
    dirty && !saving
  );
}
  }
  function discardNote(id) {
    const a = findAppointment(id);
    if (!a || CONFIG.readOnly || !state.notesLoaded ||
        state.saving.has(String(id)) || !isDirty(a)) return;
    state.edits.set(String(id), { ...savedFor(a) });
    render();
  }

  async function loadNotes(appointments, version) {
    const ids = [...new Set(appointments.map(a => String(a.schedEventId)))]
      .filter(id => /^\d+$/.test(id) && Number(id) > 0);
    // Cap per request to match the CCL parser's 500-ID limit.
    const nextSaved = new Map();
    for (let offset = 0; offset < ids.length; offset += 200) {
      const batch = ids.slice(offset, offset + 200);
      const root = await cclCall(CONFIG.notesGetProgram,
        '^MINE^,' + cclString(batch.join(',')));
      const notes = root.NOTES || root.notes || [];
      if (!Array.isArray(notes)) throw new Error('Unexpected nurse notes reply');
      notes.forEach(n => {
        const id = String(Number(n.SCH_EVENT_ID || n.sch_event_id || 0));
        const a = appointments.find(item => String(item.schedEventId) === id);
        if (!a) return;
        // Reject notes for mismatched patient/encounter IDs.
        if (Number(n.PERSON_ID || n.person_id) !== a.personId ||
            Number(n.ENCNTR_ID || n.encntr_id) !== a.encntrId) return;
        nextSaved.set(id, {
          note: String(n.NURSE_NOTE || n.nurse_note || ''),
          highlight: String(n.HIGHLIGHT || n.highlight || '').toLowerCase()
        });
      });
    }
    if (version !== state.loadVersion) return;
    const previousSaved = state.saved;
    const previousEdits = state.edits;
    const nextEdits = new Map();
    appointments.forEach(a => {
      const id = String(a.schedEventId);
      const saved = nextSaved.get(id) || { note: '', highlight: '' };
      const old = previousEdits.get(id);
      const before = previousSaved.get(id) || { note: '', highlight: '' };
      const dirty = old && (old.note !== before.note || old.highlight !== before.highlight);
      nextEdits.set(id, dirty ? { ...old } : { ...saved });
    });
    state.saved = nextSaved;
    state.edits = nextEdits;
    state.notesLoaded = true;
    state.notesError = false;
  }
  async function saveNote(id) {
    const a = findAppointment(id);
    if (!a || CONFIG.readOnly || !state.notesLoaded || !isDirty(a) ||
        state.saving.has(String(id))) return;
    const edit = { ...editsFor(a) };
    if (!a.schedEventId || !a.personId || !a.encntrId) {
      return notice('Cannot save: appointment identifiers are missing.', true);
    }
    if (edit.note.length > 1000) {
      return notice('Nurse comment must be 1000 characters or fewer.', true);
    }
    state.saving.add(String(id));
    updateSaveControls(id);
    try {
    const args = '^MINE^,' + [
    String(a.schedEventId),
    String(a.personId),
    String(a.encntrId),
    cclString(edit.note),
    cclString(edit.highlight),
    cclString('SAVE')
    ].join(',');
      const result = await cclCall(CONFIG.notesSaveProgram, args);
      if (Number(result.SUCCESS ?? result.success) !== 1 ||
          Number(result.SCH_EVENT_ID ?? result.sch_event_id) !== a.schedEventId) {
        throw new Error(String(result.MESSAGE || result.message || 'Save not confirmed'));
      }
      state.saved.set(String(id), { ...edit });
      notice('Nurse comment and highlight saved.', false, 5000);
      loadPending();
    } catch (error) {
      notice('Save failed: ' + error.message + '. Your changes are retained.', true);
    } finally {
      state.saving.delete(String(id));
      updateSaveControls(id);
      $('notesCount').textContent = visible().filter(x => editsFor(x).note.trim()).length;
    }
  }
  function editsFor(a) {
    const k = String(a.schedEventId);
    if (!state.edits.has(k)) {
      state.edits.set(k, { ...savedFor(a) });
    }
    return state.edits.get(k);
  }
  // MD-GPT ✦ When all active physicians are checked, preserve the original
  // All Attendings behaviour (including unexpected/out-of-roster attendings).
  function allPhysiciansSelected() {
    return assignmentsCurrent() && activePhysicians().every(p => state.selectedPhysicians.has(String(p.id)));
  }

  function matchesPhysicianSelection(a) {
    return canViewAll() || allPhysiciansSelected() ||
      (assignmentsCurrent() && state.selectedPhysicians.has(String(a.attendingPersonId)));
  }

  function physicianSelectionLabel() {
    if (canViewAll()) return 'All Attendings';
    if (!assignmentsCurrent()) return 'Physician Assignments Unavailable';
    const count = activePhysicians().filter(p => state.selectedPhysicians.has(String(p.id))).length;
    return allPhysiciansSelected() ? 'All Attendings' :
      count === 0 ? 'No Physicians Selected' :
      count + ' Selected Physicians';
  }

  function visible() {
    const q = state.search.toLowerCase();
    return state.appointments.filter(a =>
      matchesPhysicianSelection(a) &&
      (!q || a.ptName.toLowerCase().includes(q) || a.mrn.toLowerCase().includes(q))
    );
  }

  function allAttendingOptions() {
    const map = new Map();
    state.appointments.forEach(a => {
      const key = String(a.attendingPersonId || a.attending);
      if (!map.has(key)) map.set(key, a.attending);
    });
    if ($('pendingLayout').checked && canPrintPending()) {
      // A physician may have pending comments but no visits on the dashboard date.
      activePhysicians().forEach(({ id, name }) => {
        if (!map.has(String(id))) map.set(String(id), name);
      });
    }
    return [...map].sort((a, b) => a[1].localeCompare(b[1]));
  }

  function setPrintAttendings() {
    // Keep the existing print dialog's individual-physician options.
    const options = allAttendingOptions();
    const previous = $('printAttending').value;
    $('printAttending').innerHTML =
      '<option value="current">Use dashboard selection</option>' +
      '<option value="all">All Attendings</option>' +
      options.map(([k, n]) =>
        '<option value="' + esc(k) + '">' + esc(n) + '</option>'
      ).join('');
    $('printAttending').value =
      previous === 'current' || previous === 'all' || options.some(([k]) => k === previous)
        ? previous : 'current';
  }

  function setOptions() {
    setPrintAttendings();
    renderPhysicianSelector();
  }

  function renderPhysicianSelector() {
    const doctors = activePhysicians();
    const current = assignmentsCurrent();
    const admin = isAdmin();
    $('physicianDropdownLabel').textContent = admin ? 'Physician Assignments' : 'Assigned Physicians';
    $('physicianNurseActions').hidden = admin;
    if (admin) {
      const locked = !state.canReleaseAny || state.assignmentRefresh || state.assignmentSaving;
      $('selectAllPhysicians').disabled = true;
      $('clearPhysicianSelection').disabled = true;
      $('physicianDropdownButton').textContent = 'Physician Assignments ▾';
      $('physicianAssignmentStatus').textContent = [
        state.assignmentSaveError,
        state.assignmentLoadError || (state.assignmentSaving ? 'Releasing assignment…' :
          state.assignmentRefresh ? 'Refreshing assignments…' : '')
      ].filter(Boolean).join(' ');
      $('physicianCheckboxList').innerHTML = doctors.map(physician => {
        const id = String(physician.id);
        const assignment = current && state.assignments.get(id);
        const status = !current ? 'Status unavailable' :
          assignment ? assignmentNurseName(assignment) : 'Unassigned';
        return '<div class="admin-physician-row"><div>' +
          '<strong>' + esc(physician.name) + '</strong>' +
          '<div class="muted">' + esc(status) + '</div></div>' +
          (assignment && state.canReleaseAny
            ? '<button type="button" class="secondary" data-admin-release="' + id +
              '" aria-label="Release assignment for ' + esc(physician.name) + '"' +
              (locked ? ' disabled' : '') + '>Release</button>'
            : '') + '</div>';
      }).join('');
      return;
    }
    const nurseId = personnelKey(state.userId);
    const locked = !current || state.assignmentRefresh || state.assignmentSaving || CONFIG.readOnly || !nurseId;
    const selectedCount = current ? doctors.filter(p => state.selectedPhysicians.has(String(p.id))).length : 0;
    $('physicianDropdownButton').textContent = current
      ? selectedCount + ' of ' + doctors.length + ' Physicians Selected ▾'
      : (state.assignmentLoadError ? 'Assignments Unavailable ▾' : 'Loading Assignments… ▾');
    $('selectAllPhysicians').disabled = !!locked || doctors.every(p => state.assignments.has(String(p.id)));
    $('clearPhysicianSelection').disabled = !!locked || !selectedCount;
    $('physicianAssignmentStatus').textContent = [
      state.assignmentSaveError,
      state.assignmentLoadError || (state.accessChecked && !nurseId ? 'Logged-in personnel ID unavailable.' : '')
    ].filter(Boolean).join(' ');
    $('physicianCheckboxList').innerHTML = doctors.map(p => {
      const id = String(p.id);
      const assignment = current && state.assignments.get(id);
      const unavailable = assignment && assignment.owner !== nurseId;
      const initials = unavailable && assignment.name.split(/[\s,]+/).filter(Boolean)
        .slice(0, 2).map(word => word[0].toUpperCase()).join('');
      return '<label class="physician-checkbox-item' + (unavailable ? ' physician-unavailable' : '') + '">' +
        '<input type="checkbox" data-physician-id="' + id + '"' +
        (current && state.selectedPhysicians.has(id) ? ' checked' : '') +
        (locked || unavailable ? ' disabled' : '') + '>' +
        '<span class="physician-initials" style="background:' + p.color + '">' + esc(p.initials) + '</span>' +
        '<span>' + esc(p.name) + (unavailable
          ? ' <small title="' + esc(assignment.name || 'Another nurse') + '">Assigned' +
            (initials ? ' · ' + esc(initials) : '') + '</small>'
          : '') + '</span></label>';
    }).join('');
  }

  // MD-GPT ✦ Compact identity and assignment row; no patient data here.
  function renderAssignmentBanner() {
    const banner = $('nurseAssignmentBanner');
    if (!banner) return;
    const role = state.accessLevel === 'ADMIN' ? 'CI Admin' :
      state.accessLevel === 'EDITOR' ? 'Charge Nurse' : 'Viewer';
    const name = state.userName || (state.accessChecked ? 'Name unavailable' : 'Checking user…');
    const selected = activePhysicians().filter(p => assignmentsCurrent() && state.selectedPhysicians.has(String(p.id)));
    const nurse = banner.querySelector('[data-nurse-identity]');
    const doctors = banner.querySelector('[data-assigned-physicians]');
    if (nurse) {
      nurse.textContent = role + ' · ' + name;
      nurse.title = name;
    }
    if (doctors) {
      doctors.innerHTML = canViewAll() ? '<span class="assignment-none">All attendings</span>' :
        selected.length ? selected.map(p =>
        '<span class="assignment-physician-badge" style="background:' + p.color +
        '" title="' + esc(p.name) + '" aria-label="' + esc(p.name) + '">' +
        esc(p.initials) + '</span>'
      ).join('') : '<span class="assignment-none">' +
        (assignmentsCurrent() ? 'None selected' : state.assignmentLoadError ? 'Unavailable' : 'Loading…') + '</span>';
    }
  }

  function grouped(list) {
    const groups = new Map();
    list.forEach(a => {
      const physician = a.attending || 'Unassigned attending';
      if (!groups.has(physician)) {
        groups.set(physician, new Map());
      }
      const types = groups.get(physician);
      if (!types.has(a.apptType)) types.set(a.apptType, []);
      types.get(a.apptType).push(a);
    });
    return [...groups]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, types]) => ({
        name,
        types: [...types]
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([type, items]) => ({
            type,
            items: items.sort(
              (a, b) => a.apptDttm.localeCompare(b.apptDttm)
            )
          }))
      }));
  }
  // Compact appointment table
  function render() {
    closePalette();
    const list = visible();
    const groups = grouped(list);
    $('appointmentCount').textContent = list.length;
    $('attendingCount').textContent = groups.length;
    $('notesCount').textContent =
      list.filter(a => editsFor(a).note.trim()).length;
    $('completedCount').textContent =
      list.filter(a =>
        /checked[ -]?in/i.test(a.apptStatus || '')
      ).length;
    $('filterSummary').textContent =
      displayDate(state.date) + ' · ' +
      physicianSelectionLabel() +
      ' · ' + list.length + ' appointments';
    if (!list.length) {
      $('appointmentGroups').innerHTML =
        '<div class="empty">' +
        'No appointments match the selected date and filters.' +
        '</div>';
      return;
    }
    const showNotes = $('showNotes').checked;
    $('appointmentGroups').innerHTML = groups.map(g => {
      const closed = state.collapsed.has(g.name);
      const count = g.types.reduce(
        (s, t) => s + t.items.length, 0
      );
      return `
        <article class="physician-group">
          <button type="button"
                  class="physician-heading"
                  data-toggle="${esc(g.name)}"
                  aria-expanded="${!closed}">
            <span>${closed ? '▸' : '▾'} ${esc(g.name)}</span>
            <span class="count">${count} appointments</span>
          </button>
          ${closed ? '' : `
            <div>
              ${g.types.map(t => `
                <section class="type-group">
                  <div class="type-heading">
                    ${esc(t.type)} (${t.items.length})
                  </div>
                  <div class="table-scroll">
                    <table class="appointment-table">
                      <thead>
                        <tr>
                          <th>Appointment</th>
                          <th>Patient / MRN</th>
                          <th>Regimen / Plan</th>
                          <th>DoT</th>
                          <th>Nurse comments / Highlight</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${t.items.map(a => {
                          const edit = editsFor(a);
                          const id = esc(a.schedEventId);
                          const plan =
                            a.pplanName || a.regimenName || '—';
                          const checkedIn =
                            /^checked[\s-]?in$/i.test(
                              String(a.apptStatus || '').trim()
                            );
                          const statusHtml = checkedIn
                            ? '<span class="status-checked-in">Checked In</span>'
                            : esc(a.apptStatus || '');
                          return `
                            <tr class="${edit.highlight
                              ? 'highlight-' + edit.highlight
                              : ''}">
                              <td>
                                <span class="appt-time">
                                  ${esc(timeOf(a))}
                                </span>
                                <div class="patient-sub">
                                  ${statusHtml}
                                </div>
                              </td>
                              <td>
                                <button type="button"
                                        class="link-button"
                                        data-chart="${id}">
                                  ${esc(a.ptName)}
                                </button>

                                ${a.hospitalStatus === 'ED'
                                  ? `<span class="hospital-indicator hospital-ed"
                                           title="Emergency — ${esc(a.hospitalUnit || 'Unit unavailable')}">🚑 ED</span>`
                                  : a.hospitalStatus === 'IP'
                                  ? `<span class="hospital-indicator hospital-ip"
                                           title="Inpatient — ${esc(a.hospitalUnit || 'Unit unavailable')}">🛏️ IP</span>`
                                  : ''}

                                <div class="patient-sub">
                                  MRN: ${esc(a.mrn)}
                                  ${state.bloodPatients.has(a.personId + ':' + a.encntrId)
                                    ? `<button type="button"
                                               class="blood-results-trigger"
                                               data-blood="${id}"
                                               title="View recent blood results"
                                               aria-label="View recent blood results for ${esc(a.ptName)}">🧪 Labs</button>`
                                    : ''}
                                </div>
                              </td>
                              <td class="regimen-cell">
                                ${esc(plan)}
                                ${a.resource
                                  ? `<div class="patient-sub">${esc(a.resource)}</div>`
                                  : ''}
                              </td>
                              <td>${esc(a.dot || '—')}</td>
                              <td>
                                <div class="nurse-note-row">
                                  ${showNotes
                                    ? `<textarea
                                        class="note-input compact-note"
                                        data-note="${id}"
                                        rows="1"
                                        placeholder="Add nurse comment..."
                                        aria-label="Nurse comment for ${esc(a.ptName)}"
                                        ${CONFIG.readOnly || !state.notesLoaded ? 'readonly' : ''}
                                      >${esc(edit.note)}</textarea>`
                                    : ''}
                                  ${!CONFIG.readOnly ? `<button type="button"
                                          class="palette-trigger ${edit.highlight
                                            ? 'has-highlight palette-' + edit.highlight
                                            : ''}"
                                          data-palette="${id}"
                                          title="Choose row highlight"
                                          aria-label="Choose row highlight for ${esc(a.ptName)}"
                                          aria-haspopup="true">&#127912;</button>` : ''}
                                ${!CONFIG.readOnly && showNotes ? `
  <button
    type="button"
    class="secondary nurse-save-button"
    data-save="${id}"
    ${!state.notesLoaded || !isDirty(a) ||
      state.saving.has(String(a.schedEventId))
        ? 'disabled' : ''}
  >Save</button>
  <button
    type="button"
    class="secondary nurse-discard-button"
    data-discard="${id}"
    title="Discard unsaved comment and highlight changes"
    ${!state.notesLoaded || !isDirty(a) ||
      state.saving.has(String(a.schedEventId))
        ? 'disabled' : ''}
  >Discard</button>
  <span
    class="nurse-save-status ${
  isDirty(a)
    ? 'is-unsaved'
    : (savedFor(a).note || savedFor(a).highlight)
      ? 'is-saved'
      : ''
}"
    data-save-status="${id}"
  >
    ${isDirty(a)
  ? 'Unsaved'
  : (savedFor(a).note || savedFor(a).highlight)
    ? '✓ Saved'
    : ''}
  </span>
` : ''}
                                </div>
                              </td>
                            </tr>
                          `;
                        }).join('')}
                      </tbody>
                    </table>
                  </div>
                </section>
              `).join('')}
            </div>
          `}
        </article>
      `;
    }).join('');
    $('appointmentGroups')
      .querySelectorAll('.compact-note')
      .forEach(sizeNote);
    $('appointmentGroups').querySelectorAll('.nurse-note-row').forEach(row => {
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.flexWrap = 'nowrap';
      row.style.gap = '5px';
      const input = row.querySelector('.compact-note');
      if (input) {
        input.style.flex = '1 1 auto';
        input.style.minWidth = '0';
      }
      row.querySelectorAll('button, .nurse-save-status').forEach(control => {
        control.style.flexShrink = '0';
      });
      const discard = row.querySelector('.nurse-discard-button');
      if (discard) {
        discard.style.padding = '5px 7px';
        discard.style.fontSize = '11px';
        discard.style.whiteSpace = 'nowrap';
      }
    });
  }
  // Highlight palette popup
  let palettePopup = null;
  let paletteId = null;
  function closePalette() {
    if (palettePopup) palettePopup.remove();
    palettePopup = null;
    paletteId = null;
  }
  function togglePalette(button) {
    if (CONFIG.readOnly) return;
    const id = button.dataset.palette;
    if (palettePopup && paletteId === id) {
      closePalette();
      return;
    }
    closePalette();
    paletteId = id;
    const popup = document.createElement('div');
    popup.className = 'highlight-palette-popup';
    popup.setAttribute('role', 'group');
    popup.setAttribute('aria-label', 'Choose highlight colour');
    popup.innerHTML =
      '<button type="button" class="palette-swatch yellow" data-pick="yellow" title="Yellow" aria-label="Yellow highlight"></button>' +
      '<button type="button" class="palette-swatch green" data-pick="green" title="Green" aria-label="Green highlight"></button>' +
      '<button type="button" class="palette-swatch pink" data-pick="pink" title="Pink" aria-label="Pink highlight"></button>' +
      '<button type="button" class="palette-clear" data-pick="" title="Remove highlight" aria-label="Remove highlight">×</button>';
    document.body.appendChild(popup);
    palettePopup = popup;
    const rect = button.getBoundingClientRect();
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    const left = Math.max(
      8,
      Math.min(rect.right - width, window.innerWidth - width - 8)
    );
    const top = rect.bottom + height + 8 > window.innerHeight
      ? rect.top - height - 5
      : rect.bottom + 5;
    popup.style.left = left + 'px';
    popup.style.top = Math.max(8, top) + 'px';
    popup.addEventListener('click', function (e) {
      const swatch = e.target.closest('[data-pick]');
      if (!swatch) return;
      const a = findAppointment(id);
      if (a) editsFor(a).highlight = swatch.dataset.pick;
      closePalette();
      render();
    });
  }
  // Automatically expand notes when text wraps
  function sizeNote(textarea) {
    if (!textarea) return;
    textarea.style.height = '29px';
    textarea.style.height =
      Math.max(29, textarea.scrollHeight) + 'px';
  }
  function findAppointment(id) {
    return state.appointments.find(
      a => String(a.schedEventId) === String(id)
    );
  }
  function applink(app, args) {
    if (typeof window.APPLINK === 'function') {
      window.APPLINK(0, app, args);
      return true;
    }
    return false;
  }
  function openChart(a) {
    if (!a || !a.personId || !a.encntrId) {
      return notice(
        'Patient/encounter identifier is missing; cannot open chart.',
        true
      );
    }
    try {
      if (!applink(
        CONFIG.navigation.chartApplication,
        CONFIG.navigation.chartArguments(a)
      )) {
        notice(
          'Chart navigation requires PowerChart APPLINK. ' +
          'Confirm your working mPage launch syntax.',
          true
        );
      }
    } catch (e) {
      notice('Chart launch failed: ' + e.message, true);
    }
  }
  function canPrintPending() {
    return state.accessChecked && personnelKey(state.userId) &&
      (state.accessLevel === 'EDITOR' || canViewAll());
  }

  // Keep report data local. Never populate the popup or badge from unrestricted results.
  function pendingPrintRows(root, scope) {
    const rows = root.PENDING ?? root.pending;
    const count = root.QUAL ?? root.qual;
    const invalid = new Error('Invalid pending comments response. Please try again.');
    const status = root.STATUS_DATA?.STATUS ?? root.status_data?.status ?? root.STATUS ?? root.status;
    if (Number(root.SUCCESS ?? root.success ?? 1) !== 1 ||
        (status != null && !['S', 'SUCCESS', '1', 'OK'].includes(String(status).trim().toUpperCase())) ||
        !Array.isArray(rows) || (count != null && Number(count) !== rows.length)) throw invalid;
    const result = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') throw invalid;
      const field = key => row[key] ?? row[key.toLowerCase()];
      const note = field('NURSE_NOTE');
      if (typeof note !== 'string') throw invalid;
      const active = field('ACTIVE_IND') ?? field('ACTIVE') ?? 1;
      if (!note.trim() || ![1, '1', true].includes(active)) continue;
      const attendingPersonId = pendingAttendingId(field('ATTENDING_PERSON_ID'));
      // Only View All includes records without a linked physician, as in the popup.
      if (!attendingPersonId && !canViewAll()) continue;
      if (scope !== 'all' && scope !== 'current' && scope !== attendingPersonId) continue;
      if (!['SCH_EVENT_ID', 'PERSON_ID', 'ENCNTR_ID'].every(key => Number(field(key)) > 0) ||
          typeof field('PATIENT_NAME') !== 'string' || !field('PATIENT_NAME').trim()) throw invalid;
      const date = String(field('APPT_DTTM') || field('APPT_DATE') || '').trim();
      const dateTime = field('APPT_TIME') && !date.includes(':')
        ? date + ' ' + field('APPT_TIME') : date;
      const timestamp = Date.parse(dateTime.replace(/^(\d{4}-\d\d-\d\d)$/, '$1T00:00'));
      if (!Number.isFinite(timestamp)) throw invalid;
      const highlight = String(field('HIGHLIGHT') || '').toLowerCase();
      result.push({
        attendingPersonId, attending: String(field('ATTENDING') || 'Unassigned attending'),
        ptName: field('PATIENT_NAME'), mrn: field('MRN') ?? '', note,
        dateTime, timestamp, apptStatus: field('SCH_STATE') || '',
        highlight: ['yellow', 'pink', 'green'].includes(highlight) ? highlight : ''
      });
    }
    return result;
  }

  function selectedPrintList() {
    const value = $('printAttending').value;
    const q = state.search.toLowerCase();
    const commentsOnly = $('printOnlyWithComments').checked;

    return state.appointments.filter(a =>
      (value === 'all' ||
        (value === 'current' ? matchesPhysicianSelection(a) :
          String(a.attendingPersonId || a.attending) === value)) &&
      (!q || a.ptName.toLowerCase().includes(q) || a.mrn.toLowerCase().includes(q)) &&
      (!commentsOnly || Boolean(savedFor(a).note.trim()))
    );
  }

  function printOptions() {
    return {
      layout: document.querySelector(
        'input[name="printLayout"]:checked'
      ).value,
      notes: $('printNotes').checked,
      highlights: $('printHighlights').checked,
      statuses: $('printStatuses').checked
    };
  }
  function buildPrint(pendingRows) {
    const opts = printOptions();
    const pending = opts.layout === 'pending';
    const list = pending ? pendingRows : selectedPrintList();
    if (pending) opts.notes = true;
    const commentsReport = pending || opts.layout === 'comments';
    const worksheet = opts.layout === 'worksheet';
    const printAttending = $('printAttending').value;
    const physicianLabel =
      printAttending === 'all'
        ? 'All Attendings'
        : printAttending === 'current'
          ? physicianSelectionLabel()
          : $('printAttending').selectedOptions[0]?.textContent;
    const columns = pending ? ['Appointment date and time', 'Patient', 'MRN'] : [
      'Time', 'Patient', 'MRN', 'Regimen / Plan',
      commentsReport ? 'Resource' : 'DoT'
    ];
    if (opts.layout === 'detailed') {
      columns.push('Appointment type', 'Resource', 'Appt status');
    }
    if (opts.statuses && opts.layout !== 'detailed') {
      columns.push('Appt status');
    }
    if (opts.notes) columns.push('Nurse comments');
    if (worksheet) columns.push('Handwritten notes');
    const widths = pending ? [18, 22, 11] : commentsReport ? [8, 19, 10, 25, 12] :
      opts.layout === 'detailed' ? [7, 15, 10, 26, 7, 17, 10, 8] :
      [10, 21, 13, 42, 14];
    if (opts.statuses && opts.layout !== 'detailed') widths.push(14);
    if (opts.notes) widths.push(commentsReport ? 27 : 14);
    if (worksheet) widths.push(14);
    const total = widths.reduce((a, b) => a + b, 0);
    const table = body =>
      '<table class="print-table"><colgroup>' +
      widths.map(w =>
        '<col style="width:' +
        (w / total * 100).toFixed(3) + '%">'
      ).join('') +
      '</colgroup><thead><tr>' +
      columns.map(c => '<th>' + esc(c) + '</th>').join('') +
      '</tr></thead>' + body + '</table>';
    const row = a => {
      const e = pending ? a : commentsReport ? savedFor(a) : editsFor(a);
      const cells = pending ? [a.dateTime, a.ptName, a.mrn] : [
        timeOf(a),
        a.ptName,
        a.mrn,
        a.pplanName || a.regimenName || '',
        (commentsReport ? a.resource : a.dot) || ''
      ];
      if (opts.layout === 'detailed') {
        cells.push(
          a.apptType, a.resource || '', a.apptStatus || ''
        );
      }
      if (opts.statuses && opts.layout !== 'detailed') {
        cells.push(a.apptStatus || '');
      }
      if (opts.notes) cells.push(e.note);
      if (worksheet) cells.push('');
      return '<tr class="' +
        (opts.highlights && e.highlight
          ? 'highlight-' + e.highlight : '') +
        (worksheet ? ' worksheet-row' : '') +
        '">' +
        cells.map(v => '<td>' + esc(v) + '</td>').join('') +
        '</tr>';
    };
    let body;
    if (commentsReport) {
      const attendings = new Map();
      list.forEach(a => {
        const key = pending ? a.attendingPersonId : a.attendingPersonId || a.attending;
        if (!attendings.has(key)) attendings.set(key, { name: a.attending, items: [] });
        attendings.get(key).items.push(a);
      });
      body = table([...attendings.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ name, items }) => {
          items.sort((a, b) => pending ? a.timestamp - b.timestamp : a.apptDttm.localeCompare(b.apptDttm));
          return '<tbody class="print-attending-start">' +
            '<tr class="print-attending-heading"><th colspan="' + columns.length + '">' +
            esc(name) + '</th></tr>' + row(items[0]) + '</tbody>' +
            (items.length > 1 ? '<tbody>' + items.slice(1).map(row).join('') + '</tbody>' : '');
        }).join(''));
    } else {
      body = grouped(list).map(g =>
        '<section class="print-group">' +
        '<h2>' + esc(g.name) + '</h2>' +
        g.types.map(t =>
          '<h3>' + esc(t.type) +
          (opts.layout === 'simple' ? '' : ' (' + t.items.length + ')') + '</h3>' +
          table('<tbody>' + t.items.map(row).join('') + '</tbody>')
        ).join('') +
        '</section>'
      ).join('');
    }
    $('printArea').innerHTML =
      '<div class="print-sheet' + (commentsReport ? ' print-comments-sheet' : '') + '">' +
      '<h1>Oncology Clinic — ' +
      esc(({
        pending: 'Pending Comments Report',
        comments: 'Nurse Comments Report',
        simple: 'Simple Daily Appointment List',
        detailed: 'Detailed Appointment List',
        attending: 'Appointments by Attending',
        worksheet: 'Nurse Worksheet'
      })[opts.layout]) +
      '</h1>' +
      '<div class="print-meta">' +
      '<span>' + (pending ? '' : esc(displayDate(state.date)) + ' · ') +
      esc(physicianLabel || 'All Attendings') +
      '</span>' +
      '<span>' + list.length +
      ' appointments' + (commentsReport ? '' :
        ' · Printed ' + esc(new Date().toLocaleString('en-CA'))) +
      '</span>' +
      '</div>' +
      (list.length
        ? body
        : '<p>No appointments match the selected filters.</p>') +
      '<div class="print-footer">' +
      (commentsReport ? '' : 'Oncology Clinic · Operational appointment list · ') +
      'Handle as confidential patient information' +
      '</div></div>';
  }

  // Load appointments
  async function load() {
    if (!state.accessChecked || state.loading) return;
    const version = ++state.loadVersion;
    const requestedDate = state.date;
    state.loading = true;
    $('refreshButton').disabled = true;
    notice('Loading appointments and nurse notes...');
    try {
      const appointments = await fetchCcl(requestedDate);
      if (version !== state.loadVersion || requestedDate !== state.date) return;
      // Never replace displayed data if the notes service is unavailable.
      await loadNotes(appointments, version);
      if (version !== state.loadVersion || requestedDate !== state.date) return;
      state.appointments = appointments;
      $('lastUpdated').textContent = 'Refreshed ' +
        new Date().toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit' });
      setOptions();
      render();
      notice(hasUnsaved() ? 'Unsaved changes remain. Save before closing the dashboard.' : '');
      loadBloodSummary(appointments, version);
    } catch (error) {
      notice('Refresh failed: ' + error.message +
        '. Previous appointment data remains visible; it may be outdated.', true);
    } finally {
      state.loading = false;
      $('refreshButton').disabled = false;
    }
  }
  // Event handlers
  function bind() {
    $('appointmentDate').addEventListener('change', e => {
      if (!e.target.value) return;
              if (state.saving.size > 0) {
          e.target.value = state.date;
          notice('Please wait for the current save to finish.', true);
          return;
        }
        if (hasUnsaved() && !window.confirm('Unsaved nurse comments will be lost if you change the date. Continue?')) {
          e.target.value = state.date;
          return;
        }
        state.date = e.target.value;
        state.edits.clear();
        state.saved.clear();
        state.notesLoaded = false;
      state.appointments = [];
      // Assignments are for the clinic day, independent of appointment date.
      state.collapsed.clear();
      render();
      load();
    });
    $('physicianDropdownButton').addEventListener('click', () => {
      const panel = $('physicianDropdownPanel');
      panel.hidden = !panel.hidden;
      $('physicianDropdownButton').setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) refreshAssignments();
    });
    $('physicianCheckboxList').addEventListener('change', e => {
      const id = e.target.dataset.physicianId;
      if (id && !e.target.disabled) changeAssignments([id], e.target.checked ? 'ASSIGN' : 'RELEASE');
    });
    $('physicianCheckboxList').addEventListener('click', e => {
      const release = e.target.closest('[data-admin-release]');
      if (!release || release.disabled) return;
      e.stopPropagation();
      releaseAdminAssignment(release.dataset.adminRelease);
    });
    $('selectAllPhysicians').addEventListener('click', () => {
      changeAssignments(activePhysicians().map(p => String(p.id)), 'ASSIGN');
    });
    $('clearPhysicianSelection').addEventListener('click', () => {
      changeAssignments(activePhysicians().map(p => String(p.id)), 'RELEASE');
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('.physician-selector')) {
        $('physicianDropdownPanel').hidden = true;
        $('physicianDropdownButton').setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        $('physicianDropdownPanel').hidden = true;
        $('physicianDropdownButton').setAttribute('aria-expanded', 'false');
      }
    });
    $('searchBox').addEventListener('input', e => {
      state.search = e.target.value.trim();
      render();
    });
    $('showNotes').addEventListener('change', render);
    $('refreshButton').addEventListener('click', () => {
      refreshAssignments();
      load();
    });
    $('pendingCommentsButton').addEventListener('click', () => {
      const dialog = $('pendingCommentsDialog');
      loadPending();
      if (!dialog.open) dialog.showModal();
    });
    $('closePendingComments').addEventListener('click', () => $('pendingCommentsDialog').close());
    $('donePendingComments').addEventListener('click', () => $('pendingCommentsDialog').close());
    $('refreshPendingComments').addEventListener('click', loadPending);
    $('pendingCommentsList').addEventListener('click', e => {
        const toggle = e.target.closest('[data-pending-toggle]');

  if (toggle) {
    const key = toggle.dataset.pendingToggle;

    if (state.pendingCollapsed.has(key)) {
      state.pendingCollapsed.delete(key);
    } else {
      state.pendingCollapsed.add(key);
    }

    renderPending();
    return;
  }
      const chart = e.target.closest('[data-pending-chart]');
      if (chart) {
        const r = findPending(chart.dataset.pendingChart);
        if (r) openChart(r);
        return;
      }
      const clear = e.target.closest('[data-pending-clear]');
      if (clear) clearPending(clear.dataset.pendingClear);
    });
    
    
    $('closeBloodResults').addEventListener('click', closeBloodDialog);
    $('doneBloodResults').addEventListener('click', closeBloodDialog);
    $('refreshBloodResults').addEventListener('click', loadBloodDetails);
    $('bloodResultsDialog').addEventListener('close', () => {
      state.bloodRequestVersion++;
      state.bloodPatient = null;
    });
    $('expandAll').addEventListener('click', () => {
      state.collapsed.clear();
      render();
    });
    $('collapseAll').addEventListener('click', () => {
      grouped(visible()).forEach(g =>
        state.collapsed.add(g.name)
      );
      render();
    });
    $('appointmentGroups').addEventListener('click', e => {
      const toggle = e.target.closest('[data-toggle]');
      if (toggle) {
        const k = toggle.dataset.toggle;
        state.collapsed.has(k)
          ? state.collapsed.delete(k)
          : state.collapsed.add(k);
        render();
        return;
      }
      const blood = e.target.closest('[data-blood]');
      if (blood) {
        openBloodDialog(findAppointment(blood.dataset.blood));
        return;
      }
      const chart = e.target.closest('[data-chart]');
      if (chart) {
        openChart(findAppointment(chart.dataset.chart));
        return;
      }
      const save = e.target.closest('[data-save]');
      if (save) {
        saveNote(save.dataset.save);
        return;
      }
      const discard = e.target.closest('[data-discard]');
      if (discard) {
        discardNote(discard.dataset.discard);
        return;
      }
      const palette = e.target.closest('[data-palette]');
      if (palette) {
        togglePalette(palette);
        return;
      }
    });
    $('appointmentGroups').addEventListener('input', e => {
      if (!CONFIG.readOnly && state.notesLoaded && e.target.matches('[data-note]')) {
        const a = findAppointment(e.target.dataset.note);
        if (a) {
          editsFor(a).note = e.target.value;
          sizeNote(e.target);
            updateSaveControls(a.schedEventId);
          $('notesCount').textContent =
            visible().filter(
              x => editsFor(x).note.trim()
            ).length;
        }
      }
    });
    document.addEventListener('click', e => {
      if (
        palettePopup &&
        !e.target.closest('.highlight-palette-popup') &&
        !e.target.closest('[data-palette]')
      ) {
        closePalette();
      }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closePalette();
    });
    $('appointmentGroups').addEventListener(
      'scroll', closePalette, true
    );
    const dialog = $('printDialog');
    const printStatus = $('printAssignmentStatus');
    const printActions = [$('previewPrint'), $('doPrint')];
    let printSession = 0;
    let printRefreshPending = false;

    const commentOptions = [$('printOnlyWithComments'), $('printNotes')];
    let previousChecks;
    $('printForm').addEventListener('change', event => {
      if (event.target.name !== 'printLayout') return;
      printStatus.textContent = '';
      const pending = $('pendingLayout').checked;
      if (pending) previousChecks = commentOptions.map(input => input.checked);
      if (previousChecks) {
        commentOptions.forEach((input, i) => {
          input.disabled = pending;
          input.checked = pending || previousChecks[i];
        });
        if (!pending) previousChecks = null;
        setPrintAttendings();
      }
    });

    async function requestPendingPrint(action, status, stillActive, previewButton) {
      const scope = $('printAttending').value;
      const controls = [...printActions, $('printAttending'),
        ...document.querySelectorAll('input[name="printLayout"]')];
      if (previewButton) controls.push(previewButton);
      printRefreshPending = true;
      controls.forEach(control => { control.disabled = true; });
      $('printArea').querySelector('.print-sheet')?.remove();
      status.textContent = 'Loading pending comments…';
      try {
        if (!canPrintPending()) throw new Error('Pending report access unavailable.');
        const root = await cclCall(CONFIG.pendingProgram, '^MINE^', 30000);
        if (!stillActive()) return;
        let rows = pendingPrintRows(root, scope);
        if (scope === 'current' && !canViewAll()) {
          status.textContent = 'Refreshing physician assignments…';
          if (state.assignmentSaving) throw new Error('Please wait for assignments to finish saving.');
          await refreshAssignments();
          if (!assignmentsCurrent() || state.assignmentSaving) {
            throw new Error(state.assignmentLoadError || 'Unable to verify physician assignments.');
          }
          rows = rows.filter(matchesPendingScope);
        }
        if (!stillActive()) return;
        if (!canPrintPending() || !$('pendingLayout').checked || $('printAttending').value !== scope) {
          throw new Error('Print selection changed. Please try again.');
        }
        status.textContent = rows.length ? '' : 'No matching pending comments.';
        if (rows.length) action(rows);
      } catch (error) {
        if (stillActive()) status.textContent = 'Unable to print pending comments. ' + error.message;
      } finally {
        printRefreshPending = false;
        controls.forEach(control => { control.disabled = false; });
        $('pendingLayout').disabled = !canPrintPending();
      }
    }

    function withPrintAssignments(action, status, stillActive, previewButton) {
      if (printRefreshPending || !stillActive()) return;
      if ($('pendingLayout').checked) {
        return requestPendingPrint(action, status, stillActive, previewButton);
      }
      status.textContent = '';
      if (canViewAll() || $('printAttending').value !== 'current') {
        action();
        return;
      }
      if (state.assignmentSaving || !personnelKey(state.userId)) {
        status.textContent = state.assignmentSaving
          ? 'Wait for the physician assignment save to finish, then try again.'
          : 'Unable to verify physician assignments. Logged-in personnel ID unavailable.';
        return;
      }

      // Share any assignment GET already in progress and lock both print entry points.
      printRefreshPending = true;
      const buttons = previewButton ? [...printActions, previewButton] : printActions;
      buttons.forEach(button => { button.disabled = true; });
      status.textContent = 'Refreshing physician assignments…';
      refreshAssignments().then(() => {
        if (!stillActive()) return;
        if (!assignmentsCurrent() || state.assignmentSaving) {
          status.textContent = state.assignmentLoadError ||
            'Unable to verify current physician assignments. Try again.';
          if (previewButton) $('printArea').querySelector('.print-sheet')?.remove();
          return;
        }
        status.textContent = '';
        // If the filter changed while waiting, let the user choose the action again.
        if ($('printAttending').value === 'current' && !$('pendingLayout').checked) action();
      }).finally(() => {
        printRefreshPending = false;
        buttons.forEach(button => { button.disabled = false; });
      });
    }

    function withPrintOptions(action) {
      const session = printSession;
      withPrintAssignments(action, printStatus, () => dialog.open && printSession === session);
    }

    $('printOptionsButton').addEventListener('click', () => {
      printSession++;
      $('pendingLayout').disabled = printRefreshPending || !canPrintPending();
      printStatus.textContent = '';
      dialog.showModal();
    });
    $('closePrint').addEventListener(
      'click', () => dialog.close()
    );
    $('cancelPrint').addEventListener(
      'click', () => dialog.close()
    );
    $('previewPrint').addEventListener('click', () => withPrintOptions(rows => {
      buildPrint(rows);
      const printArea = $('printArea');
      const actions = document.createElement('div');
      actions.className = 'no-print print-preview-actions';
      actions.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-shrink:0;';

      const printButton = document.createElement('button');
      printButton.id = 'printFromPreview';
      printButton.type = 'button';
      printButton.className = 'primary';
      printButton.textContent = '▣ Print';
      const previewStatus = document.createElement('div');
      previewStatus.className = 'no-print print-assignment-status';
      previewStatus.setAttribute('role', 'status');
      printButton.addEventListener('click', () => withPrintAssignments(rows => {
        buildPrint(rows);
        printArea.prepend(toolbar, previewStatus);
        window.print();
      }, previewStatus, () => toolbar.isConnected && !dialog.open, printButton));

      const closeButton = document.createElement('button');
      closeButton.id = 'closePrintPreview';
      closeButton.type = 'button';
      closeButton.className = 'secondary close-preview-button';
      closeButton.textContent = '✕ Close Preview';
      closeButton.addEventListener('click', () => {
        document.body.classList.remove('print-preview-visible');
        printArea.innerHTML = '';
      });

      actions.appendChild(printButton);
      actions.appendChild(closeButton);
      // Preview controls live outside the printable report, so report
      // heading and metadata cannot affect their alignment.
      const toolbar = document.createElement('div');
      toolbar.className = 'no-print print-preview-toolbar';
      toolbar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:nowrap;position:sticky;top:0;z-index:20;background:#e6f0fa;border-bottom:1px solid #cbd6e3;padding:10px 12px;margin:-25px -25px 18px;';
      const label = document.createElement('strong');
      label.textContent = 'Print Preview';
      label.style.cssText = 'font-size:14px;color:#1d3d5c;white-space:nowrap;';
      toolbar.appendChild(label);
      toolbar.appendChild(actions);
      printArea.prepend(toolbar, previewStatus);
      document.body.classList.add('print-preview-visible');
      dialog.close();
      printArea.scrollIntoView({ behavior: 'smooth' });
    }));
    $('doPrint').addEventListener('click', () => withPrintOptions(rows => {
      buildPrint(rows);
      document.body.classList.remove('print-preview-visible');
      dialog.close();
      window.print();
    }));
    $('printForm').addEventListener(
      'submit', e => e.preventDefault()
    );
  }
  state.date = todayLocal();
  $('appointmentDate').value = state.date;
  bind();
  renderPhysicianSelector();
  renderAssignmentBanner();
  showAccessStatus();
  // Access must be checked before editable controls are ever displayed.
  loadAccess().then(() => {
    refreshAssignments();
    load();
    loadPending();
  });

  window.addEventListener('beforeunload', e => {
    if (!hasUnsaved()) return;
    e.preventDefault();
    e.returnValue = '';
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !assignmentsCurrent() && !state.assignmentSaving) refreshAssignments();
  });
  // Auto-refresh every 3 minutes
  setInterval(() => {
    if (!document.hidden && $('pendingCommentsDialog').open) {
      loadPending();
      return;
    }
    if (!document.hidden && !assignmentsCurrent() && !state.assignmentSaving) refreshAssignments();
    const active = document.activeElement;
    const editing = active && (
      active.matches('textarea, input[type="text"]') ||
      active.isContentEditable
    );
    if (
      state.loading ||
      state.saving.size > 0 ||
      hasUnsaved() ||
      editing ||
      document.hidden ||
      $('printDialog').open ||
      $('pendingCommentsDialog').open ||
      $('bloodResultsDialog').open
    ) {
      return;
    }
    if (!state.assignmentSaving) refreshAssignments();
    load();
  }, CONFIG.autoRefreshMs);
}());
