// Run with node tests/physician-assignments.cjs after installing Playwright and Chromium.
const { chromium } = require('playwright');
const { strict: assert } = require('node:assert');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ timezoneId: 'America/Toronto' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({ time: new Date('2026-11-18T16:00:00Z') });
    await page.addInitScript(() => {
      const mine = { PHYSICIAN_ID: '564826', NURSE_PRSNL_ID: 6227469, NURSE_NAME: 'Same Name' };
      const other = { PHYSICIAN_ID: 1253867, NURSE_PRSNL_ID: 2, NURSE_NAME: 'Same Name' };
      const appointments = [
        { id: 1, physician: 564826, patient: 'Own Patient', note: 'Saved first line\nSaved second line' },
        { id: 2, physician: '1253867', patient: 'Other Patient', note: 'Other note' },
        { id: 3, physician: 564826, patient: 'Without Comment', note: '' }
      ];
      const pending = [
        [11, 'Assigned Pending', '564826', '2026-11-19'],
        [12, 'Other Pending', 1253867, '2026-11-19'],
        [13, 'Historical Pending', 1253867, '2026-10-05'],
        [14, 'Unlinked Pending', undefined, '2026-11-19']
      ].map(([id, name, attendingId, date]) => ({
        SCH_EVENT_ID: id, PERSON_ID: id, ENCNTR_ID: id, PATIENT_NAME: name,
        ATTENDING_PERSON_ID: attendingId, ATTENDING: 'Same Doctor Name',
        APPT_DATE: date, NURSE_NOTE: 'Pending note'
      }));
      const role = new URLSearchParams(location.search).get('role');
      if (role === 'admin' || role === 'view-only') {
        pending.push({
          ...pending[0], SCH_EVENT_ID: 15, PATIENT_NAME: 'Unassigned Physician Pending',
          ATTENDING_PERSON_ID: 1883690, ATTENDING: 'Unassigned Physician'
        });
      }
      if (role) {
        appointments.push(
          { id: 4, physician: 1883690, patient: 'Unassigned Physician Patient', note: '' },
          { id: 5, physician: 0, patient: 'No Attending Patient', note: '', type: 'Chemo Clinic Lab Visit' }
        );
      }
      window.mock = { assignments: [mine, other], pending, calls: [], printed: '', printCount: 0 };
      window.APPLINK = (...args) => { mock.chart = args; };
      window.print = () => {
        mock.printCount++;
        mock.printed = document.getElementById('printArea').innerHTML;
      };
      localStorage.setItem('nygh_onc_charge_physicians_v1_6227469', '[1253867]');
      window.XMLCclRequest = class {
        open(method, program, async) { this.program = program.split(':')[0]; }
        send(args) {
          const m = window.mock;
          m.calls.push([this.program, args]);
          const finish = (data, status = 200) => {
            this.readyState = 4;
            this.status = status;
            this.responseText = JSON.stringify({ REPLY: data });
            this.onreadystatechange();
          };
          queueMicrotask(() => {
            switch (this.program) {
              case 'mrd_onc_charge_nurse_access':
                if (role === 'error') return finish({}, 503);
                if (role) return finish({
                  USER_ID: role === 'admin' ? 6227469 : 700, CAN_EDIT: role === 'admin' ? 0 : 1,
                  IS_ADMIN: role === 'inconsistent' ? 0 : 1, ACCESS_LEVEL: 'ADMIN',
                  CAN_VIEW_ALL: role === 'no-view' ? 0 : 1, CAN_RELEASE_ANY: role === 'admin' || role === 'inconsistent' ? 1 : 0
                });
                return finish({ USER_ID: '6227469', USER_NAME: 'Same Name', CAN_EDIT: 1 });
              case 'mrd_onc_charge_assign_get':
                if (m.timeoutGet) return;
                if (m.failGet) return finish({}, 503);
                if (m.holdGet) {
                  m.finishGet = () => finish({ QUAL: m.assignments.length, ASSIGNMENTS: m.assignments });
                  return;
                }
                return finish({ QUAL: m.qual ?? m.assignments.length, ASSIGNMENTS: m.assignments });
              case 'mrd_onc_charge_assign_save':
                m.completeSave = () => {
                  const [, id, action] = args.split(',');
                  if (m.failSave) {
                    m.assignments.push({ PHYSICIAN_ID: id, NURSE_PRSNL_ID: 3, NURSE_NAME: 'New Owner' });
                    return finish({ SUCCESS: 0, MESSAGE: 'Claimed by another nurse' });
                  }
                  if (action === '^ASSIGN^') m.assignments.push({ ...mine, PHYSICIAN_ID: id });
                  else m.assignments = m.assignments.filter(a => String(a.PHYSICIAN_ID) !== id);
                  return finish({ SUCCESS: 1 });
                };
                return;
              case 'mrd_onc_admin_release':
                m.completeRelease = () => {
                  if (m.failRelease) return finish({ SUCCESS: 0, MESSAGE: 'Release denied in CERT' });
                  const [, id] = args.split(',');
                  const assignment = m.assignments.find(a => String(a.PHYSICIAN_ID) === id);
                  m.assignments = m.assignments.filter(a => String(a.PHYSICIAN_ID) !== id);
                  return finish({ SUCCESS: 1, PHYSICIAN_ID: id, NURSE_PRSNL_ID: assignment.NURSE_PRSNL_ID });
                };
                return;
              case 'mrd_onc_charge_nurse_mpage':
                return finish({ LIST: appointments.map(a => ({
                  pt_name: a.patient + (args.includes('19-NOV-2026') ? ' on next date' : ''),
                  attending: 'Same Doctor Name', attending_person_id: a.physician,
                  sched_event_id: a.id, person_id: a.id, encntr_id: a.id,
                  appt_type: a.type, mrn: 'MRN' + a.id, pplan_name: 'Treatment Plan', resource: 'Chair ' + a.id,
                  appt_dttm: '2026-NOV-18 09:00', appt_status: 'Confirmed', dot: 'Day 1'
                })) });
              case 'mrd_onc_nurse_notes_get':
                return finish({ NOTES: appointments.map(a => ({
                  SCH_EVENT_ID: a.id, PERSON_ID: a.id, ENCNTR_ID: a.id, NURSE_NOTE: a.note
                })) });
              case 'mrd_onc_nurse_notes_pending':
                if (m.pendingError) return finish({ SUCCESS: 0, PENDING: m.pending });
                if (m.failPending) return finish({}, 503);
                if (m.holdPending) {
                  m.finishPending = () => finish({ PENDING: m.pending });
                  return;
                }
                return finish({ PENDING: m.pending });
              case 'mrd_onc_nurse_notes_save': {
                const id = Number(args.split(',')[1]);
                if (args.endsWith('^CLEAR^')) m.pending = m.pending.filter(row => row.SCH_EVENT_ID !== id);
                return finish({ SUCCESS: 1, SCH_EVENT_ID: id });
              }
              default: return finish({});
            }
          });
        }
      };
    });
    await page.route("http://localhost:8765/**", route => route.fulfill({ path: path.join(__dirname, '..', new URL(route.request().url()).pathname) }));
    await page.goto("http://localhost:8765/index.html");
    const at = selector => page.locator(selector);
    const check = id => at('[data-physician-id="' + id + '"]');
    const saves = () => page.evaluate(() => mock.calls.filter(([name]) => name === 'mrd_onc_charge_assign_save').map(([, args]) => args));
    const wait = async (selector, value) => {
      await page.waitForFunction(([selector, value]) => document.querySelector(selector).textContent.includes(value), [selector, value]);
    };
    await wait('#appointmentCount', '2');
    await wait('#pendingCount', '1');
    assert.match(await at('#appointmentGroups').innerText(), /Own Patient/);
    await at('#physicianDropdownButton').click();
    assert(await check(564826).isChecked());
    assert(await check(1253867).isDisabled());
    assert.match(await at('#physicianCheckboxList').innerText(), /Assigned · SN/);
    await check(1883690).click();
    await page.waitForFunction(() => !!mock.completeSave);
    assert(await check(4316564).isDisabled());
    await check(1883690).dispatchEvent('change');
    assert.deepEqual(await saves(), ['^MINE^,1883690,^ASSIGN^']);
    await page.evaluate(() => mock.completeSave());
    await wait('#physicianDropdownButton', '2 of 9');
    assert(await check(1883690).isChecked());
    await check(1883690).click();
    await page.waitForFunction(() => mock.calls.some(([, args]) => args === '^MINE^,1883690,^RELEASE^'));
    await page.evaluate(() => mock.completeSave());
    await wait('#physicianDropdownButton', '1 of 9');
    assert(!(await check(1883690).isChecked()));
    await page.evaluate(() => { mock.failSave = true; });
    await check(4316564).click();
    await page.waitForFunction(() => mock.calls.some(([, args]) => args === '^MINE^,4316564,^ASSIGN^'));
    await page.evaluate(() => mock.completeSave());
    await wait('#physicianAssignmentStatus', 'Claimed by another nurse');
    await wait('#physicianCheckboxList', 'Assigned · NO');
    assert(await check(4316564).isDisabled());
    assert(!(await check(4316564).isChecked()));

    assert.equal(await at('#nurseCommentsReportButton, #nurseCommentsReportDialog').count(), 0);
    const printArea = at('#printArea');
    await at('#printOptionsButton').click();
    assert.equal(await at('input[name="printLayout"]').count(), 6);
    assert.equal(await at('input[name="printLayout"]').first().getAttribute('value'), 'comments');
    assert(await at('input[value="comments"]').isChecked());
    assert.equal(await at('#printAttending').inputValue(), 'current');
    for (const id of ['printOnlyWithComments', 'printNotes']) assert(await at('#' + id).isChecked());
    for (const id of ['printHighlights', 'printStatuses']) assert(!(await at('#' + id).isChecked()));

    const printCount = () => page.evaluate(() => mock.printCount);
    const assignmentGets = () => page.evaluate(() => mock.calls.filter(([name]) => name === 'mrd_onc_charge_assign_get').length);
    const callsBeforePrint = await assignmentGets();
    await page.evaluate(() => { mock.holdGet = true; });
    await at('#previewPrint').click();
    await wait('#printAssignmentStatus', 'Refreshing physician assignments');
    assert(!(await printArea.isVisible()));
    assert(await at('#doPrint').isDisabled());
    await at('#doPrint').dispatchEvent('click');
    assert.equal(await assignmentGets(), callsBeforePrint + 1);
    await page.evaluate(() => { mock.holdGet = false; mock.finishGet(); });
    await printArea.waitFor({ state: 'visible' });
    assert.deepEqual(await printArea.locator('thead th').allTextContents(),
      ['Time', 'Patient', 'MRN', 'Regimen / Plan', 'Resource', 'Nurse comments']);
    assert.match(await printArea.innerText(), /Own Patient/);
    assert.doesNotMatch(await printArea.innerText(), /Without Comment|Other Patient/);
    assert.match(await printArea.innerText(), /Treatment Plan/);
    assert.match(await printArea.innerText(), /Chair 1/);
    assert.match(await printArea.textContent(), /Saved first line\nSaved second line/);
    await page.emulateMedia({ media: 'print' });
    assert(await printArea.isVisible());
    assert(!(await at('#printFromPreview').isVisible()));
    assert.equal(await printArea.locator('thead').evaluate(el => getComputedStyle(el).display), 'table-header-group');
    const pdf = await page.pdf({ preferCSSPageSize: true });
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => {
      mock.initialAssignments = mock.assignments;
      mock.assignments = [{ PHYSICIAN_ID: 1253867, NURSE_PRSNL_ID: '6227469' }];
    });
    await at('#printFromPreview').click();
    await page.waitForFunction(() => mock.printCount === 1);
    const updatedPrint = await page.evaluate(() => mock.printed);
    assert.match(updatedPrint, /Other Patient/);
    assert.doesNotMatch(updatedPrint, /Own Patient/);
    assert.match(await printArea.innerText(), /Other Patient/);
    assert.equal(await assignmentGets(), callsBeforePrint + 2);

    await page.evaluate(() => { mock.failGet = true; });
    await at('#printFromPreview').click();
    await wait('#printArea .print-assignment-status', 'CCL request status 503');
    assert.equal(await printCount(), 1);
    assert.equal(await printArea.locator('.print-sheet').count(), 0);
    await at('#closePrintPreview').click();

    await at('#printOptionsButton').click();
    await at('#previewPrint').click();
    await wait('#printAssignmentStatus', 'CCL request status 503');
    assert(!(await printArea.isVisible()));
    await page.evaluate(() => { mock.failGet = false; mock.qual = 2; });
    await at('#doPrint').click();
    await wait('#printAssignmentStatus', 'Unexpected physician assignment response');
    assert.equal(await printCount(), 1);
    await page.evaluate(() => { delete mock.qual; mock.timeoutGet = true; });
    await at('#doPrint').click();
    await wait('#printAssignmentStatus', 'Refreshing physician assignments');
    await page.clock.fastForward(30001);
    await wait('#printAssignmentStatus', 'timed out');
    assert.equal(await printCount(), 1);
    assert(await at('#printDialog').isVisible());

    await page.evaluate(() => {
      mock.timeoutGet = false;
      mock.assignments = mock.initialAssignments;
    });
    await at('#doPrint').click();
    await page.waitForFunction(() => mock.printCount === 2);
    assert.match(await page.evaluate(() => mock.printed), /Own Patient/);
    assert.doesNotMatch(await page.evaluate(() => mock.printed), /Other Patient/);

    const explicitGets = await assignmentGets();
    for (const layout of ['comments', 'simple', 'detailed', 'attending', 'worksheet']) {
      await at('#printOptionsButton').click();
      await at('input[name="printLayout"][value="' + layout + '"]').check();
      await at('#printAttending').selectOption('all');
      await at('#previewPrint').click();
      assert.match(await printArea.innerText(), /Own Patient/);
      assert.match(await printArea.innerText(), /Other Patient/);
      if (layout === 'comments') assert.equal(await printArea.locator('.print-attending-heading').count(), 2);
      if (layout === 'detailed') assert.match(await printArea.innerText(), /Appointment type/);
      if (layout === 'worksheet') assert.match(await printArea.innerText(), /Handwritten notes/);
      await at('#printFromPreview').click();
      await at('#closePrintPreview').click();
      await at('#printOptionsButton').click();
      await at('#doPrint').click();
      assert.match(await page.evaluate(() => mock.printed), /Other Patient/);
    }

    await at('#appointmentDate').fill('2026-11-19');
    await wait('#appointmentGroups', 'Own Patient on next date');
    await at('#printOptionsButton').click();
    await at('input[value="comments"]').check();
    await at('#printAttending').selectOption('1253867');
    await at('#doPrint').click();
    const selectedPrint = await page.evaluate(() => mock.printed);
    assert.match(selectedPrint, /Other Patient on next date/);
    assert.doesNotMatch(selectedPrint, /Own Patient/);
    assert.match(selectedPrint, /Nov 19|November 19|19 Nov/);
    assert(await page.evaluate(() => mock.calls.every(([name]) => name !== 'mrd_onc_nurse_com_print_mpage')));
    assert.equal(await assignmentGets(), explicitGets);

    await page.evaluate(() => { mock.failGet = true; });
    await at('#refreshButton').click();
    await wait('#physicianDropdownButton', 'Assignments Unavailable');
    await page.evaluate(() => { mock.failGet = false; mock.qual = 1; });
    await at('#physicianDropdownButton').click();
    await wait('#physicianAssignmentStatus', 'Unexpected physician assignment response');
    await page.evaluate(() => { delete mock.qual; mock.timeoutGet = true; });
    await at('#physicianDropdownButton').click();
    await at('#physicianDropdownButton').click();
    await page.clock.fastForward(30001);
    await wait('#physicianAssignmentStatus', 'timed out');
    await page.evaluate(() => { mock.timeoutGet = false; mock.assignments = []; });
    await at('#refreshButton').click();
    await wait('#physicianDropdownButton', '0 of 9');
    await page.evaluate(() => {
      mock.assignments = [{ PHYSICIAN_ID: 1253867, NURSE_PRSNL_ID: '6227469' }];
    });
    await page.clock.setSystemTime(new Date('2026-11-19T05:00:01Z'));
    await page.clock.fastForward(180001);
    await wait('#appointmentGroups', 'Other Patient');
    await at('[data-note="2"]').fill('Synthetic note');
    await at('[data-palette="2"]').click();
    await at('[data-pick="yellow"]').click();
    await at('[data-save="2"]').click();
    await wait('#notice', 'Nurse comment and highlight saved.');
    assert(await page.evaluate(() => mock.calls.some(([name, args]) =>
      name === 'mrd_onc_nurse_notes_save' && args.includes('^Synthetic note^,^yellow^,^SAVE^'))));
    await page.clock.fastForward(5001);
    assert.equal(await at('#notice').textContent(), '');
    await wait('#pendingCount', '2');
    await page.evaluate(() => {
      mock.holdGet = true;
      mock.holdPending = true;
      delete mock.finishGet;
    });
    await at('#pendingCommentsButton').click();
    assert(await at('#pendingCommentsDialog').isVisible());
    const pendingList = '#pendingCommentsList';
    const assertPendingLoading = async () => {
      assert.equal(await at(pendingList).textContent(), 'Loading pending comments…');
      assert.equal(await at(pendingList).getAttribute('aria-busy'), 'true');
      assert.equal(await at('#pendingCount').textContent(), 'Loading…');
      assert.equal(await at('[data-pending-clear]').count(), 0);
    };
    await assertPendingLoading();
    await page.waitForFunction(() => typeof mock.finishGet === 'function');
    await page.evaluate(() => {
      mock.holdGet = false;
      mock.finishGet();
    });
    await page.waitForFunction(() => typeof mock.finishPending === 'function');
    await assertPendingLoading();
    await page.evaluate(() => {
      mock.holdPending = false;
      mock.finishPending();
    });
    await wait(pendingList, 'Historical Pending');
    assert.equal(await at(pendingList).getAttribute('aria-busy'), 'false');
    assert.equal(await at('#pendingCount').textContent(), '2');
    assert.doesNotMatch(await at(pendingList).innerText(), /Assigned Pending|Unlinked Pending/);

    const getCount = await assignmentGets();
    await page.evaluate(() => { mock.holdGet = true; });
    await at('#refreshPendingComments').click();
    await assertPendingLoading();
    await at('#refreshPendingComments').click();
    assert.equal(await assignmentGets(), getCount + 1);
    await page.evaluate(() => {
      mock.holdGet = false;
      mock.assignments = [{ PHYSICIAN_ID: 564826, NURSE_PRSNL_ID: 6227469 }];
      mock.finishGet();
    });
    await wait(pendingList, 'Assigned Pending');
    assert.equal(await at('#pendingCount').textContent(), '1');
    assert.doesNotMatch(await at(pendingList).innerText(), /Other Pending|Historical Pending|Unlinked Pending/);

    await page.evaluate(() => { mock.assignments = []; });
    page.once('dialog', dialog => dialog.accept());
    await at('[data-pending-clear="11"]').click();
    await wait(pendingList, 'No physicians are currently assigned to you.');
    assert.equal(await at('#pendingCount').textContent(), '0');
    assert.equal(await page.evaluate(() => mock.calls.filter(([, args]) => args.endsWith('^CLEAR^')).length), 0);

    await page.evaluate(() => {
      mock.assignments = [{ PHYSICIAN_ID: 1253867, NURSE_PRSNL_ID: 6227469 }];
    });
    await page.evaluate(() => {
      mock.holdGet = true;
      delete mock.finishGet;
    });
    await page.clock.fastForward(180001);
    await page.waitForFunction(() => typeof mock.finishGet === 'function');
    await assertPendingLoading();
    await page.evaluate(() => {
      mock.holdGet = false;
      mock.finishGet();
    });
    await wait(pendingList, 'Historical Pending');
    page.once('dialog', dialog => dialog.accept());
    await at('[data-pending-clear="13"]').click();
    await wait('#notice', 'Pending comment resolved and archived.');
    await wait(pendingList, 'Other Pending');
    assert.equal(await at('#pendingCount').textContent(), '1');
    assert.doesNotMatch(await at(pendingList).innerText(), /Historical Pending/);

    await page.evaluate(() => { mock.failGet = true; });
    await at('#refreshPendingComments').click();
    await wait(pendingList, 'Unable to load physician assignments');
    assert.equal(await at('#pendingCount').textContent(), '0');
    assert.equal(await at('[data-pending-clear]').count(), 0);
    await page.evaluate(() => { mock.failGet = false; mock.qual = 0; });
    await at('#refreshPendingComments').click();
    await wait(pendingList, 'Unexpected physician assignment response');
    assert.equal(await at('#pendingCount').textContent(), '0');
    await at('#donePendingComments').click();
    await page.goto('http://localhost:8765/index.html?role=admin');
    await wait('#chargeNurseAccessStatus', 'CI Admin · View All');
    await wait('#appointmentCount', '5');
    assert.match(await at('#appointmentGroups').innerText(), /Unassigned Physician Patient/);
    assert.match(await at('#appointmentGroups').innerText(), /No Attending Patient/);
    assert.match(await at('[data-note="1"]').inputValue(), /Saved first line/);
    assert.equal(await at('[data-note]:not([readonly])').count(), 0);
    assert.equal(await at('[data-palette], [data-save]').count(), 0);
    await at('#searchBox').fill('MRN4');
    await wait('#appointmentCount', '1');
    await at('#searchBox').fill('');
    await at('#printOptionsButton').click();
    await at('[name="printLayout"][value="simple"]').check();
    await at('#printOnlyWithComments').uncheck();
    await at('#doPrint').click();
    assert.match(await page.evaluate(() => mock.printed), /Unassigned Physician Patient/);

    await at('#pendingCommentsButton').click();
    await wait('#pendingCount', '5');
    for (const patient of ['Assigned Pending', 'Other Pending', 'Historical Pending',
      'Unlinked Pending', 'Unassigned Physician Pending']) {
      await wait(pendingList, patient);
    }
    assert.equal(await at('.pending-attending-group').count(), 4);
    const otherGroup = at('[data-pending-toggle="1253867"]');
    await otherGroup.click();
    assert.equal(await otherGroup.getAttribute('aria-expanded'), 'false');
    assert.equal(await at('[data-pending-chart="12"]').count(), 0);
    await otherGroup.click();
    await wait(pendingList, 'Other Pending');
    await at('[data-pending-chart="12"]').click();
    assert.deepEqual(await page.evaluate(() => mock.chart), [
      0, 'PowerChart.exe', '/PERSONID=12 /ENCNTRID=12'
    ]);
    assert.equal(await at('[data-pending-clear]').count(), 0);
    await page.evaluate(() => {
      const clear = document.createElement('button');
      clear.dataset.pendingClear = '12';
      const confirm = window.confirm;
      window.confirm = () => true;
      document.getElementById('pendingCommentsList').appendChild(clear);
      clear.click();
      window.confirm = confirm;
    });
    assert.equal(await page.evaluate(() => mock.calls.filter(([, args]) => args.endsWith('^CLEAR^')).length), 0);

    await page.evaluate(() => { mock.failGet = true; mock.holdPending = true; });
    const adminAssignmentGets = await assignmentGets();
    await at('#refreshPendingComments').click();
    await page.waitForFunction(() => typeof mock.finishPending === 'function');
    await assertPendingLoading();
    assert.equal(await assignmentGets(), adminAssignmentGets);
    await page.evaluate(() => {
      mock.pending = [];
      mock.holdPending = false;
      mock.finishPending();
    });
    await wait(pendingList, 'No pending nurse comments.');
    assert.equal(await at('#pendingCount').textContent(), '0');
    await page.evaluate(() => { mock.failGet = false; });
    await at('#donePendingComments').click();

    await at('#physicianDropdownButton').click();
    assert.equal(await at('.admin-physician-row').count(), 9);
    assert(await at('#physicianNurseActions').isHidden());
    assert(await at('#selectAllPhysicians').isDisabled());
    await at('#selectAllPhysicians').dispatchEvent('click');
    assert.deepEqual(await saves(), []);
    const release = at('[data-admin-release="1253867"]');
    const releaseCalls = () => page.evaluate(() => mock.calls.filter(([name]) =>
      name === 'mrd_onc_admin_release').map(([, args]) => args));
    const confirmations = [];
    page.once('dialog', dialog => {
      confirmations.push(dialog.message());
      return dialog.dismiss();
    });
    await release.click();
    assert.match(confirmations[0], /Jeffrey Silverman.*Same Name/);
    assert.deepEqual(await releaseCalls(), []);

    await page.evaluate(() => { mock.failRelease = true; });
    page.once('dialog', dialog => dialog.accept());
    await release.click();
    assert(await release.isDisabled());
    await page.evaluate(() => {
      const button = document.querySelector('[data-admin-release="1253867"]');
      button.disabled = false;
      const confirm = window.confirm;
      window.confirm = () => true;
      button.click();
      window.confirm = confirm;
      mock.completeRelease();
    });
    await wait('#physicianAssignmentStatus', 'Release denied in CERT');
    assert.deepEqual(await releaseCalls(), ['^MINE^,1253867']);
    assert.equal(await release.count(), 1);

    const loads = () => page.evaluate(() => mock.calls.filter(([name]) =>
      name === 'mrd_onc_charge_nurse_mpage').length);
    const beforeReleaseLoads = await loads();
    await page.evaluate(() => { mock.failRelease = false; });
    page.once('dialog', dialog => dialog.accept());
    await release.click();
    await page.evaluate(() => mock.completeRelease());
    await page.waitForFunction(() => !document.querySelector('[data-admin-release="1253867"]'));
    await wait('.admin-physician-row:nth-child(2)', 'Unassigned');
    assert.equal(await loads(), beforeReleaseLoads + 1);
    await wait('#appointmentCount', '5');
    assert.deepEqual(await saves(), []);
    for (const [role, label, count] of [
      ['view-only', 'CI Admin · View All', '5'],
      ['no-view', 'CI Admin · Read-only', '0'],
      ['inconsistent', 'Read-only', '0'],
      ['error', 'Read-only', '0']
    ]) {
      await page.goto('http://localhost:8765/index.html?role=' + role);
      await wait('#chargeNurseAccessStatus', label);
      await wait('#appointmentCount', count);
      assert(await at('#selectAllPhysicians').isDisabled());
      await at("#printOptionsButton").click();
      assert.equal(await at("#pendingLayout").isEnabled(), role === "view-only");
      await at("#cancelPrint").click();
      assert.equal(await at('[data-admin-release]').count(), 0);
      await page.evaluate(() => {
        const button = document.createElement('button');
        button.dataset.adminRelease = '1253867';
        window.confirm = () => true;
        document.getElementById('physicianCheckboxList').appendChild(button);
        button.click();
      });
      assert.deepEqual(await releaseCalls(), []);
      await at('#pendingCommentsButton').click();
      if (role === 'view-only') {
        await wait('#pendingCount', '5');
        await wait(pendingList, 'Other Pending');
      } else {
        await wait('#pendingCount', '0');
        assert.doesNotMatch(await at(pendingList).innerText(), /Other Pending|Unlinked Pending/);
      }
      assert.equal(await at('[data-pending-clear]').count(), 0);
    }
    await page.goto('http://localhost:8765/index.html');
    await wait('#pendingCount', '1');
    assert.equal(await at('#runOriginalReport').count(), 0);
    await at('#searchBox').fill('no match');
    await page.evaluate(() => {
      Object.assign(mock.pending[0], { ATTENDING: 'Zulu', APPT_TIME: '08:45', MRN: '00123',
        HIGHLIGHT: 'yellow', SCH_STATE: 'Booked' });
      Object.assign(mock.pending[1], { ATTENDING: 'Alpha', APPT_DATE: '2026-11-19 11:30' });
      Object.assign(mock.pending[2], { ATTENDING: 'Alpha', APPT_DATE: '2026-OCT-05 14:30' });
      mock.pending.push({ ...mock.pending[0], NURSE_NOTE: 'Inactive', ACTIVE_IND: 0 },
        { ...mock.pending[0], PATIENT_NAME: 'Blank', NURSE_NOTE: '  ' });
    });
    await at('#printOptionsButton').click();
    await at('#printNotes').uncheck();
    await at('#printOnlyWithComments').uncheck();
    await at('#pendingLayout').check();
    for (const id of ['printNotes', 'printOnlyWithComments']) {
      assert(await at('#' + id).isDisabled());
      assert(await at('#' + id).isChecked());
    }
    await at('[value="worksheet"]').check();
    for (const id of ['printNotes', 'printOnlyWithComments']) {
      assert(await at('#' + id).isEnabled());
      assert(!(await at('#' + id).isChecked()));
    }
    await at('#pendingLayout').check();
    await at('#previewPrint').click();
    await wait('#printArea', 'Assigned Pending');
    assert.deepEqual(await printArea.locator('thead th').allTextContents(),
      ['Appointment date and time', 'Patient', 'MRN', 'Nurse comments']);
    assert.deepEqual(await printArea.locator('td').allTextContents(),
      ['2026-11-19 08:45', 'Assigned Pending', '00123', 'Pending note']);
    assert.equal(await printArea.locator('.highlight-yellow').count(), 0);
    await page.evaluate(() => {
      mock.assignments[1].NURSE_PRSNL_ID = 6227469;
      mock.pending[1].NURSE_NOTE = 'Fresh note';
    });
    await at('#printFromPreview').click();
    await page.waitForFunction(() => mock.printCount === 1);
    assert.deepEqual(await printArea.locator('.print-attending-heading').allTextContents(), ['Alpha', 'Zulu']);
    assert.match(await printArea.textContent(), /Historical Pending.*Other Pending.*Fresh note.*Assigned Pending.*confidential/s);
    await page.evaluate(() => { mock.assignments[0].NURSE_PRSNL_ID = 2; });
    await at('#printFromPreview').click();
    await page.waitForFunction(() => mock.printCount === 2);
    assert.doesNotMatch(await printArea.textContent(), /Assigned Pending/);
    await page.evaluate(() => { mock.failPending = true; });
    await at('#printFromPreview').click();
    await wait('#printArea .print-assignment-status', '503');
    assert.equal(await printArea.locator('.print-sheet').count(), 0);
    await at('#closePrintPreview').click();
    await page.evaluate(() => { mock.failPending = false; mock.failGet = true; });
    await at('#printOptionsButton').click();
    await at('#doPrint').click();
    await wait('#printAssignmentStatus', '503');
    assert.equal(await printCount(), 2);
    await at('#printAttending').selectOption('564826');
    await at('#printHighlights').check();
    await at('#printStatuses').check();
    await at('#doPrint').click();
    await page.waitForFunction(() => mock.printCount === 3);
    assert.match(await printArea.textContent(), /Assigned Pending.*Booked.*Pending note/);
    assert.doesNotMatch(await printArea.textContent(), /Other Pending|Inactive|Blank/);
    assert.equal(await printArea.locator('.highlight-yellow').count(), 1);
    await at('#printOptionsButton').click();
    await at('#printAttending').selectOption('all');
    await at('#doPrint').click();
    await page.waitForFunction(() => mock.printCount === 4);
    assert.match(await printArea.textContent(), /Historical Pending.*Other Pending.*Assigned Pending/s);
    assert.equal(await at('#pendingCount').textContent(), '0');
    await at('#printOptionsButton').click();
    await page.evaluate(() => { mock.pendingError = true; });
    await at('#doPrint').click();
    await wait('#printAssignmentStatus', 'Invalid pending');
    assert.equal(await printCount(), 4);
    await page.evaluate(() => { mock.pendingError = false; mock.pending = []; });
    await at('#doPrint').click();
    await wait('#printAssignmentStatus', 'No matching');
    await page.evaluate(() => { mock.pending = {}; });
    await at('#doPrint').click();
    await wait('#printAssignmentStatus', 'Invalid pending');
    await page.evaluate(() => { mock.holdPending = true; });
    const pendingGets = () => page.evaluate(() => mock.calls.filter(([n]) => n.endsWith('_pending')).length);
    const before = await pendingGets();
    await at('#doPrint').click();
    assert(await at('#previewPrint').isDisabled());
    await at('#previewPrint').dispatchEvent('click');
    assert.equal(await pendingGets(), before + 1);
    await page.clock.fastForward(30001);
    await wait('#printAssignmentStatus', 'timed out');
    await page.evaluate(() => mock.finishPending());
    assert.equal(await printCount(), 4);
    assert.equal(await printArea.locator('.print-sheet').count(), 0);

    await page.goto('http://localhost:8765/index.html?role=admin');
    await wait('#pendingCount', '5');
    await at('#printOptionsButton').click();
    await at('#pendingLayout').check();
    await at('#doPrint').click();
    await page.waitForFunction(() => mock.printCount === 1);
    assert.match(await printArea.textContent(), /Unassigned Physician Pending/);
    assert.match(await printArea.textContent(), /Unlinked Pending/);
    assert.equal(await printArea.locator('.print-attending-heading').count(), 4);
    assert.deepEqual(errors, []);
    console.log('Mocked Chromium workflow passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
