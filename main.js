// State Management
let state = {
    theme: 'light',
    completion_progress: 0,
    active_tags: {
        cc: [],
        sym: [],
        eye: [],
        onset: [],
        vc: [],
        consult: [],
        surg: [],
        trauma: [],
        med: [],
        fam: [],
        allergy: [],
        rx: [],
        sle_od: [],
        sle_os: [],
        fundus_od: [],
        fundus_os: []
    }
};

// BUG FIX #4: Use replaceAll (or a regex with /g flag) to replace ALL underscores,
// not just the first one. group.replace('_', '-') only replaces the first underscore,
// so groups like 'sle_od' would resolve to 'sle-od' but 'fundus_od' would still fail.
function toggleCustomTag(group) {
    const containerId = group.replace(/_/g, '-') + '-quick';
    const container = document.getElementById(containerId);
    if (!container) return;

    const existing = container.querySelector('.inline-tag-input');
    if (existing) {
        existing.focus();
        return;
    }

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Type finding...';
    input.className = 'inline-tag-input';
    input.style.width = '120px';
    input.style.fontSize = '0.75rem';
    input.style.padding = '0.2rem 0.5rem';
    input.style.borderRadius = '6px';
    input.style.border = '1px dashed var(--accent)';
    input.style.background = 'transparent';
    input.style.outline = 'none';

    const finishInput = () => {
        const value = input.value.trim();
        if (value) {
            const tag = document.createElement('span');
            tag.className = 'tag tag-sm active';
            tag.textContent = value;
            tag.onclick = function() { toggleTag(this, group); };

            if (!state.active_tags[group]) state.active_tags[group] = [];
            state.active_tags[group].push(value);
            container.insertBefore(tag, input);
            saveDraft();
            updateProgress();
            updateLiveSummary();
        }
        input.remove();
    };

    input.onkeydown = (e) => {
        if (e.key === 'Enter') finishInput();
        if (e.key === 'Escape') input.remove();
    };

    input.onblur = finishInput;

    container.appendChild(input);
    input.focus();
}

// Helper to update save button visual states dynamically based on required field completion
function updateSaveButtonsState() {
    const nameVal = document.getElementById('name')?.value.trim();
    const dateVal = document.getElementById('examdate')?.value.trim();
    const phoneVal = document.getElementById('phone')?.value.trim();

    const allFilled = !!(nameVal && dateVal && phoneVal);
    
    document.querySelectorAll('button[onclick="saveRecord()"]').forEach(btn => {
        if (allFilled) {
            btn.style.opacity = '1';
            btn.style.cursor = 'pointer';
        } else {
            btn.style.opacity = '0.55'; // Dim save button to indicate incomplete required fields
        }
    });
}

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    loadTheme();
    setupEventListeners();
    
    // Check if we are editing an existing record
    const params = new URLSearchParams(window.location.search);
    if (params.get('edit') === 'true') {
        loadEditRecordIfNeeded();
    } else {
        loadDraft(); // Otherwise restore the unsaved draft
    }
    
    updateProgress();
    if (window.lucide) {
        lucide.createIcons();
    }

    // Add input listeners for required fields to dynamically update save button status
    ['name', 'examdate', 'phone'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', updateSaveButtonsState);
            el.addEventListener('change', updateSaveButtonsState);
        }
    });
    // Run initially to style based on loaded state
    updateSaveButtonsState();
});

// ── Edit Record Flow ──────────────────────────────────────────────────────────
// Normal visits always show a blank form. Data is only restored when coming
// from the records archive via the Edit button (?edit=true).
function loadEditRecordIfNeeded() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('edit') === 'true') {
        const raw = localStorage.getItem('opto-edit-record');
        if (raw) {
            try {
                const record = JSON.parse(raw);
                populateFormFromRecord(record);
                localStorage.removeItem('opto-edit-record');
                const pageName = window.location.pathname.split('/').pop() || 'history-record.html';
                window.history.replaceState({}, '', pageName);
                updateLiveSummary();
                updateProgress();
                updateSaveButtonsState();
            } catch(e) {
                console.error('Failed to load edit record', e);
            }
        }
    }
    // No else — fresh blank form for every new visit
}

function populateFormFromRecord(record) {
    const inputs = record.data?.inputs || {};

    // ── Step 1: Restore all input / select / textarea values ──────────────────
    if (Object.keys(inputs).length > 0) {
        Object.entries(inputs).forEach(([id, val]) => {
            const el = document.getElementById(id);
            if (el && val !== undefined && val !== null && val !== '') {
                el.value = val;
            }
        });
    } else {
        // Fallback for older records that didn't store a full data snapshot
        const nameEl = document.getElementById('name');
        const dateEl = document.getElementById('examdate');
        if (nameEl) nameEl.value = record.patientName || '';
        if (dateEl) dateEl.value = record.examDate || '';
    }

    // ── Step 2: Restore clinical tags (active state) ────────────────────────
    const tags = record.data?.tags || record.tags || {};
    if (tags && typeof tags === 'object') {
        Object.keys(tags).forEach(group => {
            if (!state.active_tags[group]) state.active_tags[group] = [];
            state.active_tags[group] = Array.isArray(tags[group]) ? tags[group] : [];

            document.querySelectorAll(`[onclick*="toggleTag(this, '${group}')"]`).forEach(el => {
                if (state.active_tags[group].includes(el.textContent.trim())) {
                    el.classList.add('active');
                }
            });
        });
    }

    // ── Step 3: Auto-reveal hidden cards that have restored data ────────────
    // Any card-* div that is currently hidden but contains a filled input
    // should be made visible so the clinician can see the restored values.
    document.querySelectorAll('[id^="card-"]').forEach(card => {
        if (card.style.display === 'none' || card.style.display === '') {
            const hasData = Array.from(card.querySelectorAll('input, select, textarea'))
                .some(el => el.value && el.value.trim() !== '' && el.value !== el.defaultValue);
            if (hasData) {
                card.style.display = 'block';
                // Also mark the corresponding toggle tag as active
                const cardId = card.id.replace('card-', '');
                document.querySelectorAll(`[onclick*="toggleMedHistoryCard(this, '${cardId}')"]`)
                    .forEach(btn => btn.classList.add('active'));
            }
        }
    });

    // ── Step 4: Show edit mode banner ───────────────────────────────────────
    // Remove any existing banner first
    const existing = document.getElementById('edit-mode-banner');
    if (existing) existing.remove();

    const banner = document.createElement('div');
    banner.id = 'edit-mode-banner';
    banner.style.cssText = [
        'position:fixed', 'top:1rem', 'right:1rem',
        'background:var(--accent)', 'color:white',
        'padding:0.6rem 1.1rem', 'border-radius:12px',
        'font-size:0.85rem', 'font-weight:600',
        'z-index:9999', 'box-shadow:0 4px 20px rgba(59,130,246,0.4)',
        'display:flex', 'align-items:center', 'gap:0.6rem',
        'transition:opacity 0.4s'
    ].join(';');
    banner.innerHTML = `
        ✏️ Editing record for <strong style="margin-left:4px;">${record.patientName || 'Patient'}</strong>
        <button onclick="this.parentElement.remove()"
            style="background:rgba(255,255,255,0.2);border:none;color:white;
                   border-radius:6px;width:22px;height:22px;cursor:pointer;
                   font-size:0.9rem;display:flex;align-items:center;justify-content:center;">✕</button>
    `;
    document.body.appendChild(banner);

    // Auto-dismiss after 5 seconds
    setTimeout(() => {
        if (banner.parentElement) {
            banner.style.opacity = '0';
            setTimeout(() => banner.remove(), 400);
        }
    }, 5000);
}

// ── Event Listeners ───────────────────────────────────────────────────────────
function setupEventListeners() {
    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
        themeBtn.addEventListener('click', toggleTheme);
    }

    // Input changes for live summary and progress (Event Delegation)
    document.addEventListener('input', (e) => {
        if (e.target.matches('input, select, textarea')) {
            updateProgress();
            updateLiveSummary();
        }
    });

    // Auto-save to records archive when the clinician navigates away or closes the tab.
    // Only saves if at least a patient name has been entered.
    window.addEventListener('beforeunload', () => {
        autoSaveRecord();
    });
}

// ── Auto-Save on Exit ─────────────────────────────────────────────────────────
// Silently saves the current form to 'opto-history' when the page is left.
// Skips save if the name field is empty (nothing meaningful to save).
function autoSaveRecord() {
    const nameEl = document.getElementById('name');
    const name = nameEl ? nameEl.value.trim() : '';
    if (!name) return; // Nothing to save — blank form

    const date = document.getElementById('examdate')?.value || new Date().toLocaleDateString();
    const diagEl = document.getElementById('diag');
    let diagnosis = diagEl ? diagEl.value || 'No diagnosis recorded' : 'No diagnosis recorded';

    if (!diagEl) {
        const refHistContainer = document.getElementById('refraction-history-container');
        if (refHistContainer && refHistContainer.style.display !== 'none') {
            const noPGP = document.getElementById('no-pgp-checkbox')?.checked;
            if (noPGP) {
                diagnosis = `Refraction History: No PGP`;
            } else {
                const odSph = document.getElementById('pgp-od-sph')?.value || '0.00';
                const osSph = document.getElementById('pgp-os-sph')?.value || '0.00';
                diagnosis = `PGP Refraction OD: ${odSph} / OS: ${osSph}`;
            }
        } else {
            diagnosis = 'Patient History Record Compiled';
        }
    }

    const cc = state.active_tags.cc.join(', ') || 'N/A';
    const summaryText = `CC: ${cc} | Diagnosis: ${diagnosis}`;

    const pageName = window.location.pathname.split('/').pop() || '';
    let currentModule = 'history';
    if (pageName.includes('refraction')) currentModule = 'refraction';
    if (pageName.includes('examination') || pageName.includes('exam')) currentModule = 'exam';

    const record = {
        id: Date.now(),
        patientName: name,
        examDate: date,
        diagnosis: diagnosis,
        timestamp: new Date().toLocaleString(),
        summary: summaryText,
        module: currentModule,
        tags: JSON.parse(JSON.stringify(state.active_tags)),
        data: {
            tags: JSON.parse(JSON.stringify(state.active_tags)),
            inputs: {}
        }
    };

    document.querySelectorAll('input, select, textarea').forEach(el => {
        if (el.id) record.data.inputs[el.id] = el.value;
    });

    let records = [];
    try {
        records = JSON.parse(localStorage.getItem('opto-history')) || [];
    } catch(e) {
        records = [];
    }

    // Avoid duplicate saves: skip if the same patient was saved in the last 60 seconds
    const lastRecord = records[0];
    const sixtySecondsAgo = Date.now() - 60000;
    if (lastRecord && lastRecord.patientName === name && (lastRecord.id || 0) > sixtySecondsAgo) {
        return; // Already saved this session
    }

    records.unshift(record);
    if (records.length > 50) records = records.slice(0, 50);
    localStorage.setItem('opto-history', JSON.stringify(records));
}

// ── Theme Logic ───────────────────────────────────────────────────────────────
function toggleTheme() {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    applyTheme();
}

function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);

    // BUG FIX #3: Guard against null icon element — theme-toggle may not exist
    // on every page (e.g. index.html). Without this check, setAttribute throws.
    const icon = document.querySelector('#theme-toggle i');
    if (icon) {
        icon.setAttribute('data-lucide', state.theme === 'dark' ? 'moon' : 'sun');
        if (window.lucide) {
            lucide.createIcons();
        }
    }

    localStorage.setItem('opto-theme', state.theme);
}

function loadTheme() {
    state.theme = localStorage.getItem('opto-theme') || 'light';
    applyTheme();
}

// ── Progress Tracking ─────────────────────────────────────────────────────────
function updateProgress() {
    const allFields = document.querySelectorAll('input:not([type="hidden"]), select, textarea');
    const totalFields = allFields.length;

    // BUG FIX #1: Guard against division by zero when no form fields exist.
    if (totalFields === 0) {
        state.completion_progress = 0;
        return;
    }

    const filledFields = Array.from(allFields)
        .filter(el => el.value && el.value.trim() !== '').length;

    const progress = Math.round((filledFields / totalFields) * 100);
    state.completion_progress = progress;

    // Update progress bar if it exists on this page
    const progressFill = document.querySelector('.progress-fill');
    if (progressFill) {
        progressFill.style.width = progress + '%';
    }
}

// ── Tag Management ────────────────────────────────────────────────────────────
function toggleTag(el, group) {
    el.classList.toggle('active');
    const tagText = el.textContent.trim();

    if (!state.active_tags[group]) state.active_tags[group] = [];

    if (el.classList.contains('active')) {
        if (!state.active_tags[group].includes(tagText)) {
            state.active_tags[group].push(tagText);
        }
    } else {
        state.active_tags[group] = state.active_tags[group].filter(t => t !== tagText);
    }

    updateLiveSummary();
    updateProgress();
    saveDraft();
}

function addChipValue(inputId, value) {
    const el = document.getElementById(inputId);
    if (!el) return;

    const currentVal = el.value.trim();
    if (currentVal === "") {
        el.value = value;
    } else if (!currentVal.includes(value)) {
        el.value = currentVal + ", " + value;
    }

    updateLiveSummary();
    updateProgress();
    saveDraft();
}

// ── Live Summary ──────────────────────────────────────────────────────────────
function updateLiveSummary() {
    const summaryEl = document.getElementById('live-summary');
    if (!summaryEl) return;

    // BUG FIX #2: All getElementById calls must be null-checked before accessing .value.
    const nameEl     = document.getElementById('name');
    const ageEl      = document.getElementById('age');
    const sexEl      = document.getElementById('sex');
    const durationEl = document.getElementById('cc-duration');
    const vTypeEl    = document.getElementById('cc-vision-type');
    const eyeEl      = document.getElementById('cc-eye');
    const eomEl      = document.getElementById('eom');
    const pupilsEl   = document.getElementById('pupils');
    const ctDistEl   = document.getElementById('ct-dist');
    const diagEl     = document.getElementById('diag');
    const adviceEl   = document.getElementById('advice');
    const optomEl    = document.getElementById('dr-optom');
    const ophthalEl  = document.getElementById('dr-ophthal');

    const name        = nameEl     ? nameEl.value     || 'New Patient'  : 'New Patient';
    const age         = ageEl      ? ageEl.value       : '';
    const sex         = sexEl      ? sexEl.value       : '';
    const duration    = durationEl ? durationEl.value  : '';
    const vType       = vTypeEl    ? vTypeEl.value     : '';
    const eyeAffected = eyeEl      ? eyeEl.value       : '';
    const eom         = eomEl      ? eomEl.value       : '';
    const pupils      = pupilsEl   ? pupilsEl.value    : '';
    const ctDist      = ctDistEl   ? ctDistEl.value    : '';
    const diag        = diagEl     ? diagEl.value      || 'Pending...'  : 'Pending...';
    const advice      = adviceEl   ? adviceEl.value    || 'Pending...'  : 'Pending...';
    const optom       = optomEl    ? optomEl.value     : '';
    const ophthalm    = ophthalEl  ? ophthalEl.value   : '';

    const ccTags = [...state.active_tags.cc];
    const customCC = document.getElementById('custom-cc')?.value.trim();
    if (customCC) ccTags.push(customCC);
    const cc = ccTags.join(', ') || 'N/A';

    const ocularHost = [
        ...state.active_tags.vc,
        ...state.active_tags.surg,
        ...state.active_tags.trauma
    ].filter(v => v !== 'None' && v !== 'Not Aware').join(', ') || 'No significant history';

    const medHistory = state.active_tags.med.filter(v => v !== 'Not Aware').join(', ') || 'None reported';

    const refHistContainer = document.getElementById('refraction-history-container');
    let refHistSummary = '';
    if (refHistContainer && refHistContainer.style.display !== 'none') {
        const noPGP = document.getElementById('no-pgp-checkbox')?.checked;

        let pgpSummary = '';
        if (noPGP) {
            pgpSummary = `OD/OS: No PGP<br>`;
        } else {
            const odSph = document.getElementById('pgp-od-sph')?.value || '0.00';
            const odCyl = document.getElementById('pgp-od-cyl')?.value || '0.00';
            const odAxis = document.getElementById('pgp-od-axis')?.value || '0°';
            const odAdd = document.getElementById('pgp-od-add')?.value || '0.00';
            
            const osSph = document.getElementById('pgp-os-sph')?.value || '0.00';
            const osCyl = document.getElementById('pgp-os-cyl')?.value || '0.00';
            const osAxis = document.getElementById('pgp-os-axis')?.value || '0°';
            const osAdd = document.getElementById('pgp-os-add')?.value || '0.00';

            pgpSummary = `OD: ${odSph} / ${odCyl} x ${odAxis} Add ${odAdd}<br>` +
                         `OS: ${osSph} / ${osCyl} x ${osAxis} Add ${osAdd}<br>`;
        }

        // Visual Acuity summary from new table
        const unaidedDistOD = document.getElementById('va-unaided-dist-od')?.value || '-';
        const unaidedDistOS = document.getElementById('va-unaided-dist-os')?.value || '-';
        const unaidedNearOD = document.getElementById('va-unaided-near-od')?.value || '-';
        const unaidedNearOS = document.getElementById('va-unaided-near-os')?.value || '-';
        
        refHistSummary = `<br><span style="display:block; margin-top:0.4rem; font-weight:700; color:var(--accent); font-size:0.75rem; text-transform:uppercase;">PGP:</span>` +
            pgpSummary +
            `<span style="display:block; margin-top:0.3rem; font-weight:700; color:var(--accent); font-size:0.75rem; text-transform:uppercase;">Visual Acuity (Unaided):</span>` +
            `Dist — OD: ${unaidedDistOD} | OS: ${unaidedDistOS}<br>` +
            `Near — OD: ${unaidedNearOD} | OS: ${unaidedNearOS}`;
    }

    const objRefContainer = document.getElementById('objective-refraction-container');
    let objRefSummary = '';
    if (objRefContainer && objRefContainer.style.display !== 'none') {
        const odSph = document.getElementById('obj-od-sph')?.value || '0.00';
        const odCyl = document.getElementById('obj-od-cyl')?.value || '0.00';
        const odAxis = document.getElementById('obj-od-axis')?.value || '0°';
        
        const osSph = document.getElementById('obj-os-sph')?.value || '0.00';
        const osCyl = document.getElementById('obj-os-cyl')?.value || '0.00';
        const osAxis = document.getElementById('obj-os-axis')?.value || '0°';

        objRefSummary = `
            <div class="summary-item">
                <span class="summary-label">Objective Refraction</span>
                OD: ${odSph} / ${odCyl} x ${odAxis}<br>
                OS: ${osSph} / ${osCyl} x ${osAxis}
            </div>
        `;
    }

    const diagSection = diagEl ? `
        <div class="summary-item">
            <span class="summary-label">Clinical Impression</span>
            ${diag}
        </div>
    ` : '';

    const adviceSection = adviceEl ? `
        <div class="summary-item">
            <span class="summary-label">Advised Management</span>
            ${advice}
        </div>
    ` : '';

    // BUG FIX #8: Check completion_progress BEFORE building the HTML string.
    if (state.completion_progress === 0) {
        summaryEl.innerHTML = `
            <p style="color: var(--text-muted); text-align: center; padding: 2rem 0;">
                Start filling the form to generate a live clinical summary.
            </p>
        `;
        return;
    }

    summaryEl.innerHTML = `
        <div class="summary-item">
            <span class="summary-label">Patient Demographics</span>
            <strong>${name}</strong>${age ? `, ${age}Y` : ''}${sex ? ` / ${sex}` : ''}
        </div>
        <div class="summary-item">
            <span class="summary-label">Chief Complaint</span>
            ${cc}${duration ? ` (${duration})` : ''}
            ${vType ? `<br>Type: ${vType}` : ''}
            ${eyeAffected ? `<br>Eye: ${eyeAffected}` : ''}
        </div>
        <div class="summary-item">
            <span class="summary-label">Clinical Observations</span>
            ${eom ? `EOM: ${eom}<br>` : ''}
            ${pupils ? `Pupils: ${pupils}<br>` : ''}
            ${ctDist ? `Cover Test: ${ctDist}` : ''}
        </div>
        <div class="summary-item">
            <span class="summary-label">Relevant History</span>
            Ocular: ${ocularHost}<br>
            Medical: ${medHistory}${refHistSummary}
        </div>
        ${diagSection}
        ${adviceSection}
        ${optom || ophthalm ? `
        <div class="summary-item" style="border-top: 1px dashed var(--border); margin-top: 1rem; padding-top: 0.5rem; font-size: 0.75rem;">
            ${optom ? `Optometrist: ${optom}<br>` : ''}
            ${ophthalm ? `Ophthalmologist: ${ophthalm}` : ''}
        </div>` : ''}
    `;
}

// ── Action Functions ──────────────────────────────────────────────────────────
function clearAll() {
    showClinicalAlert(
        'Clear Form Data?',
        '<p>Are you sure you want to clear all active selections, clinical findings, and patient entry fields? <strong>This action cannot be undone.</strong></p>',
        'confirm',
        () => {
            Object.keys(state.active_tags).forEach(key => { state.active_tags[key] = []; });
            document.querySelectorAll('.tag.active').forEach(tag => tag.classList.remove('active'));
            document.querySelectorAll('input, select, textarea').forEach(el => { el.value = ''; });

            const durationUnit = document.getElementById('duration-unit');
            if (durationUnit) durationUnit.value = 'Days';

            const pageName = window.location.pathname.split('/').pop() || '';
            let currentModule = 'history';
            if (pageName.includes('refraction')) currentModule = 'refraction';
            if (pageName.includes('examination') || pageName.includes('exam')) currentModule = 'exam';
            localStorage.removeItem(`opto-draft-${currentModule}`);

            saveDraft();
            updateProgress();
            updateLiveSummary();
            
            showClinicalAlert('Form Cleared', 'All fields and options have been successfully reset.', 'success');
        }
    );
}

function addMedicationCard() {
    const list = document.getElementById('medications-list');
    if (!list) return;
    const count = list.querySelectorAll('.medication-card').length + 1;

    const card = document.createElement('div');
    card.className = 'medication-card glass';
    card.style = 'padding: 1rem; border-radius: 12px; margin-bottom: 1rem; border: 1px solid var(--border);';

    // BUG FIX #9: Dynamic medication inputs now have unique IDs so saveDraft()
    // can capture their values.
    const uid = `med-${Date.now()}`;
    card.innerHTML = `
        <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem;">
            <span style="font-size: 0.7rem; font-weight: bold; color: var(--accent); text-transform: uppercase;">Medication History ${count}</span>
            <button class="tag tag-sm" style="padding: 0 0.4rem; color: var(--danger); border-color: var(--danger); font-size: 0.6rem;" onclick="this.closest('.medication-card').remove()">Remove</button>
        </div>
        <div class="grid-2">
            <div class="input-group">
                <label>Medication Name</label>
                <input type="text" id="${uid}-name" placeholder="e.g. Metformin" class="med-name">
            </div>
            <div class="input-group">
                <label>Disease / Indication</label>
                <input type="text" id="${uid}-indication" placeholder="e.g. Diabetes" class="med-indication">
            </div>
        </div>
        <div class="grid-3" style="margin-top: 1rem;">
            <div class="input-group">
                <label>Route</label>
                <select id="${uid}-route" class="med-route">
                    <option>Oral</option><option>Drops</option><option>Injection</option><option>Other</option>
                </select>
            </div>
            <div class="input-group">
                <label>Timing</label>
                <select id="${uid}-timing" class="med-timing">
                    <option>AM</option><option>PM</option><option>BD</option><option>TDS</option>
                </select>
            </div>
            <div class="input-group">
                <label>Duration</label>
                <input type="text" id="${uid}-duration" placeholder="e.g. 5 years" class="med-duration">
            </div>
        </div>
    `;
    list.appendChild(card);
}

// Custom Glassmorphic Clinical Alert Dialog - Replaces native browser popups with premium UI
function showClinicalAlert(title, details = [], type = 'warning', onConfirm = null) {
    // Remove any existing clinical alert modal first
    const existing = document.getElementById('clinical-alert-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'clinical-alert-modal';
    overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(15, 23, 42, 0.6);
        backdrop-filter: blur(10px);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 100000;
        opacity: 0;
        transition: opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    `;

    const card = document.createElement('div');
    card.className = 'glass';
    card.style.cssText = `
        background: var(--bg-card, rgba(30, 41, 59, 0.85));
        border: 1px solid var(--border, rgba(255, 255, 255, 0.15));
        padding: 2.25rem;
        border-radius: 24px;
        width: 90%;
        max-width: 460px;
        box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
        transform: translateY(24px);
        transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
        color: var(--text, #f8fafc);
        font-family: 'Inter', system-ui, -apple-system, sans-serif;
    `;

    const header = document.createElement('div');
    const accentColor = type === 'success' ? 'var(--success, #10b981)' : 'var(--danger, #ef4444)';
    header.style.cssText = `
        display: flex;
        align-items: center;
        gap: 0.85rem;
        margin-bottom: 1.25rem;
        font-size: 1.3rem;
        font-weight: 700;
        color: ${accentColor};
    `;
    
    const icon = type === 'success' 
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

    header.innerHTML = `
        ${icon}
        <span>${title}</span>
    `;

    const body = document.createElement('div');
    body.style.cssText = `
        font-size: 0.95rem;
        line-height: 1.6;
        color: var(--text-muted, #94a3b8);
        margin-bottom: 2rem;
    `;
    
    let bodyHtml = '';
    if (type === 'success') {
        bodyHtml = typeof details === 'string' ? details : `<p>The clinical record has been successfully compiled and stored.</p>`;
    } else if (type === 'confirm') {
        bodyHtml = typeof details === 'string' ? details : `<p>Are you sure you want to proceed with this action?</p>`;
    } else {
        bodyHtml = `
            <p style="margin-bottom: 0.85rem; font-weight: 500; color: var(--text);">Please enter the following required patient information before saving:</p>
            <ul style="margin-left: 1.25rem; list-style-type: none; display: flex; flex-direction: column; gap: 0.5rem; color: var(--text);">
                ${details.map(d => `<li style="font-weight: 600; display:flex; align-items:center; gap: 6px;"><span style="color: var(--danger); font-size: 1.2rem;">•</span> ${d}</li>`).join('')}
            </ul>
        `;
    }
    body.innerHTML = bodyHtml;

    const footer = document.createElement('div');
    footer.style.cssText = `
        display: flex;
        justify-content: flex-end;
        gap: 0.75rem;
    `;

    const dismiss = () => {
        overlay.style.opacity = '0';
        card.style.transform = 'translateY(24px)';
        setTimeout(() => overlay.remove(), 300);
    };

    if (type === 'confirm') {
        const cancelBtn = document.createElement('button');
        cancelBtn.style.cssText = `
            padding: 0.65rem 1.75rem;
            font-size: 0.95rem;
            font-weight: 600;
            border-radius: 12px;
            cursor: pointer;
            background: transparent;
            border: 1px solid var(--border, rgba(255, 255, 255, 0.15));
            color: var(--text-muted, #94a3b8);
            transition: all 0.2s ease;
        `;
        cancelBtn.innerHTML = `Cancel`;
        cancelBtn.onmouseenter = () => { cancelBtn.style.background = 'rgba(255, 255, 255, 0.05)'; };
        cancelBtn.onmouseleave = () => { cancelBtn.style.background = 'transparent'; };
        cancelBtn.onclick = dismiss;

        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'btn btn-danger';
        confirmBtn.style.cssText = `
            padding: 0.65rem 1.75rem;
            font-size: 0.95rem;
            font-weight: 600;
            border-radius: 12px;
            cursor: pointer;
            background: var(--danger, #ef4444);
            border: none;
            color: white;
            transition: all 0.2s ease;
            box-shadow: 0 4px 12px rgba(239, 68, 68, 0.25);
        `;
        confirmBtn.innerHTML = `Clear All`;
        confirmBtn.onclick = () => {
            dismiss();
            if (typeof onConfirm === 'function') onConfirm();
        };

        footer.appendChild(cancelBtn);
        footer.appendChild(confirmBtn);
    } else {
        const btn = document.createElement('button');
        btn.className = 'btn btn-primary';
        btn.style.cssText = `
            padding: 0.65rem 2rem;
            font-size: 0.95rem;
            font-weight: 600;
            border-radius: 12px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.5rem;
            transition: all 0.2s ease;
            box-shadow: 0 4px 12px rgba(59, 130, 246, 0.25);
        `;
        btn.innerHTML = `<span>OK</span>`;
        btn.onclick = dismiss;
        footer.appendChild(btn);
    }

    overlay.onclick = (e) => { if (e.target === overlay) dismiss(); };

    card.appendChild(header);
    card.appendChild(body);
    card.appendChild(footer);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    // Trigger animations
    requestAnimationFrame(() => {
        overlay.style.opacity = '1';
        card.style.transform = 'translateY(0)';
    });

    // Handle Enter/Esc keypresses to close modal
    const keyHandler = (e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
            dismiss();
            document.removeEventListener('keydown', keyHandler);
        }
    };
    document.addEventListener('keydown', keyHandler);
}

function validateRequiredFields() {
    const nameEl = document.getElementById('name');
    const dateEl = document.getElementById('examdate');
    const phoneEl = document.getElementById('phone');

    const missing = [];
    if (!nameEl || !nameEl.value.trim()) missing.push({ el: nameEl, name: 'Patient Name' });
    if (!dateEl || !dateEl.value.trim()) missing.push({ el: dateEl, name: 'Date of Exam' });
    if (!phoneEl || !phoneEl.value.trim()) missing.push({ el: phoneEl, name: 'Phone No.' });

    if (missing.length > 0) {
        // Smooth scroll to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
        
        // Wait for scroll to complete
        setTimeout(() => {
            const first = missing[0];
            if (first.el) {
                first.el.focus();
                // Apply a highlighted visual status state
                first.el.style.borderColor = 'var(--danger)';
                first.el.style.boxShadow = '0 0 0 4px rgba(239, 68, 68, 0.2)';
                first.el.style.transition = 'all 0.3s ease';
                
                // Clear highlight style on input
                first.el.addEventListener('input', function onInput() {
                    first.el.style.borderColor = '';
                    first.el.style.boxShadow = '';
                    first.el.removeEventListener('input', onInput);
                });
            }
            
            // Show custom clinical missing fields dialog inside website
            showClinicalAlert('Required Fields Missing!', missing.map(m => m.name), 'warning');
        }, 400);
        
        return false;
    }
    return true;
}

function saveRecord() {
    if (!validateRequiredFields()) {
        return; // Halt save operation completely
    }

    const nameEl = document.getElementById('name');
    const name = nameEl ? nameEl.value || 'Unnamed Patient' : 'Unnamed Patient';
    const date = document.getElementById('examdate')?.value || new Date().toLocaleDateString();
    const diagEl = document.getElementById('diag');
    let diagnosis = diagEl ? diagEl.value || 'No diagnosis recorded' : 'No diagnosis recorded';

    if (!diagEl) {
        const refHistContainer = document.getElementById('refraction-history-container');
        if (refHistContainer && refHistContainer.style.display !== 'none') {
            const noPGP = document.getElementById('no-pgp-checkbox')?.checked;
            if (noPGP) {
                diagnosis = `Refraction History: No PGP`;
            } else {
                const odSph = document.getElementById('pgp-od-sph')?.value || '0.00';
                const osSph = document.getElementById('pgp-os-sph')?.value || '0.00';
                diagnosis = `PGP Refraction OD: ${odSph} / OS: ${osSph}`;
            }
        } else {
            diagnosis = 'Patient History Record Compiled';
        }
    }

    const ccTags = [...state.active_tags.cc];
    const customCC = document.getElementById('custom-cc')?.value.trim();
    if (customCC) ccTags.push(customCC);
    const cc = ccTags.join(', ') || 'N/A';
    const summaryText = `CC: ${cc} | Diagnosis: ${diagnosis}`;

    const pageName = window.location.pathname.split('/').pop() || '';
    let currentModule = 'history';
    if (pageName.includes('refraction')) currentModule = 'refraction';
    if (pageName.includes('examination') || pageName.includes('exam')) currentModule = 'exam';

    const record = {
        id: Date.now(),
        patientName: name,
        examDate: date,
        diagnosis: diagnosis,
        timestamp: new Date().toLocaleString(),
        summary: summaryText,
        module: currentModule,
        tags: JSON.parse(JSON.stringify(state.active_tags)), // top-level for display
        data: {
            tags: JSON.parse(JSON.stringify(state.active_tags)),
            inputs: {}
        }
    };

    document.querySelectorAll('input, select, textarea').forEach(el => {
        if (el.id) record.data.inputs[el.id] = el.value;
    });

    let records = [];
    try {
        records = JSON.parse(localStorage.getItem('opto-history')) || [];
    } catch (e) {
        console.error("Failed to parse opto-history", e);
        records = [];
    }
    records.unshift(record);

    if (records.length > 50) {
        records = records.slice(0, 50);
    }

    // Key: 'opto-history' (hyphen) — standardised across the entire codebase
    localStorage.setItem('opto-history', JSON.stringify(records));

    // Clear draft for this page since it is successfully saved
    localStorage.removeItem(`opto-draft-${currentModule}`);

    // Show custom clinical success modal directly inside website
    showClinicalAlert('Record Saved Successfully!', `The clinical record for <strong>${name}</strong> has been successfully saved to the patient records archive.`, 'success');
}

function copySummaryText() {
    const nameEl   = document.getElementById('name');
    const diagEl   = document.getElementById('diag');
    const adviceEl = document.getElementById('advice');
    const optomEl  = document.getElementById('dr-optom');
    const ophthalEl = document.getElementById('dr-ophthal');

    const name    = nameEl   ? nameEl.value   || 'Unnamed Patient' : 'Unnamed Patient';
    const diag    = diagEl   ? diagEl.value   || 'Not specified'   : 'Not specified';
    const advice  = adviceEl ? adviceEl.value || 'Not specified'   : 'Not specified';
    const optom   = optomEl  ? optomEl.value  : '';
    const ophthalm = ophthalEl ? ophthalEl.value : '';
    const ccTags = [...state.active_tags.cc];
    const customCC = document.getElementById('custom-cc')?.value.trim();
    if (customCC) ccTags.push(customCC);
    const cc = ccTags.join(', ') || 'N/A';

    const refHistContainer = document.getElementById('refraction-history-container');
    let refHistText = '';
    if (refHistContainer && refHistContainer.style.display !== 'none') {
        const noPGP = document.getElementById('no-pgp-checkbox')?.checked;
        const status = document.getElementById('va-aided-status')?.value || 'Unaided';
        const odVa = document.getElementById('va-od-val')?.value || '-';
        const osVa = document.getElementById('va-os-val')?.value || '-';

        let pgpText = '';
        if (noPGP) {
            pgpText = `\nRefraction History (PGP):\n  No PGP reported`;
        } else {
            const odSph = document.getElementById('pgp-od-sph')?.value || '0.00';
            const odCyl = document.getElementById('pgp-od-cyl')?.value || '0.00';
            const odAxis = document.getElementById('pgp-od-axis')?.value || '0°';
            const odAdd = document.getElementById('pgp-od-add')?.value || '0.00';
            
            const osSph = document.getElementById('pgp-os-sph')?.value || '0.00';
            const osCyl = document.getElementById('pgp-os-cyl')?.value || '0.00';
            const osAxis = document.getElementById('pgp-os-axis')?.value || '0°';
            const osAdd = document.getElementById('pgp-os-add')?.value || '0.00';

            pgpText = `\nRefraction History (PGP):` +
                `\n  OD (Right Eye): SPH: ${odSph} | CYL: ${odCyl} | AXIS: ${odAxis} | ADD: ${odAdd}` +
                `\n  OS (Left Eye):  SPH: ${osSph} | CYL: ${osCyl} | AXIS: ${osAxis} | ADD: ${osAdd}`;
        }
        
        refHistText = pgpText +
            `\nDistance VA (${status}):` +
            `\n  OD: ${odVa} | OS: ${osVa}\n`;
    }

    let text = `OPTOMETRY RECORD SUMMARY
-------------------------
Patient: ${name}
Chief Complaint: ${cc}`;

    if (refHistText) {
        text += refHistText;
    }
    if (diagEl) {
        text += `\nDiagnosis: ${diag}`;
    }
    if (adviceEl) {
        text += `\nAdvice: ${advice}`;
    }
    if (optom || ophthalm) {
        text += `\n${optom ? `Optometrist: ${optom}\n` : ''}${ophthalm ? `Ophthalmologist: ${ophthalm}\n` : ''}`;
    }
    text += `\nReport Generated: ${new Date().toLocaleString()}`;

    navigator.clipboard.writeText(text).then(() => {
        showClinicalAlert('Copied to Clipboard', 'Optometry record summary has been successfully copied to your clipboard.', 'success');
    }).catch(err => {
        console.error('Clipboard error:', err);
        showClinicalAlert('Clipboard Copy Failed', 'Please copy the summary manually from the screen.', 'warning');
    });
}

function exportToExcel() {
    if (!window.XLSX) {
        alert("Excel Export Library (SheetJS) is not loaded properly. Please check your internet connection.");
        return;
    }

    // Helper: get field value or '----' if empty
    const fv = (id) => {
        const el = document.getElementById(id);
        if (!el) return '----';
        const v = el.value ? el.value.trim() : '';
        return v || '----';
    };

    // Helper: get active tags for a group or '----'
    const ft = (group) => {
        const tags = state.active_tags[group];
        return (tags && tags.length > 0) ? tags.join(', ') : '----';
    };

    const data = [];

    // ── Section 1: Patient Information ────────────────────────────────────────
    data.push({ "Section": "PATIENT INFORMATION", "Field": "", "OD / Value": "", "OS": "" });
    data.push({ "Section": "", "Field": "MRD No.", "OD / Value": fv('mrd'), "OS": "" });
    data.push({ "Section": "", "Field": "Patient Name", "OD / Value": fv('name'), "OS": "" });
    data.push({ "Section": "", "Field": "Date of Exam", "OD / Value": fv('examdate'), "OS": "" });
    data.push({ "Section": "", "Field": "Occupation", "OD / Value": fv('occupation'), "OS": "" });
    data.push({ "Section": "", "Field": "Phone No.", "OD / Value": fv('phone'), "OS": "" });
    data.push({ "Section": "", "Field": "Age", "OD / Value": fv('age'), "OS": "" });
    data.push({ "Section": "", "Field": "Sex", "OD / Value": fv('sex'), "OS": "" });
    data.push({ "Section": "", "Field": "", "OD / Value": "", "OS": "" });

    // ── Section 2: Chief Complaint ─────────────────────────────────────────────
    data.push({ "Section": "CHIEF COMPLAINT", "Field": "", "OD / Value": "", "OS": "" });
    data.push({ "Section": "", "Field": "Primary Complaints", "OD / Value": ft('cc'), "OS": "" });
    data.push({ "Section": "", "Field": "Other Complaint (Custom)", "OD / Value": fv('custom-cc'), "OS": "" });
    data.push({ "Section": "", "Field": "Duration", "OD / Value": fv('cc-duration'), "OS": "" });
    data.push({ "Section": "", "Field": "Vision Type", "OD / Value": fv('cc-vision-type'), "OS": "" });
    data.push({ "Section": "", "Field": "Eye Affected", "OD / Value": fv('cc-eye'), "OS": "" });
    data.push({ "Section": "", "Field": "Onset", "OD / Value": fv('cc-onset'), "OS": "" });
    data.push({ "Section": "", "Field": "Associated Symptoms (Tags)", "OD / Value": ft('sym'), "OS": "" });
    data.push({ "Section": "", "Field": "Other Symptoms (Custom)", "OD / Value": fv('custom-sym'), "OS": "" });
    data.push({ "Section": "", "Field": "", "OD / Value": "", "OS": "" });

    // ── Section 3: Clinical History ────────────────────────────────────────────
    data.push({ "Section": "CLINICAL HISTORY", "Field": "", "OD / Value": "", "OS": "" });
    data.push({ "Section": "", "Field": "Current Vision Correction", "OD / Value": ft('vc'), "OS": "" });
    data.push({ "Section": "", "Field": "Lens Type", "OD / Value": fv('vc-lens-type'), "OS": "" });
    data.push({ "Section": "", "Field": "Patient Consultation", "OD / Value": fv('patient-consultation'), "OS": "" });
    data.push({ "Section": "", "Field": "Ocular Surgeries", "OD / Value": ft('surg'), "OS": "" });
    data.push({ "Section": "", "Field": "Trauma History", "OD / Value": ft('trauma'), "OS": "" });
    // Medical History
    data.push({ "Section": "", "Field": "DM — Medication Duration", "OD / Value": fv('med-dm-dur'), "OS": "" });
    data.push({ "Section": "", "Field": "Drug Allergy Severity", "OD / Value": fv('allergy-drug-severity'), "OS": "" });
    data.push({ "Section": "", "Field": "Drug Allergy Triggers", "OD / Value": fv('allergy-drug-note'), "OS": "" });
    data.push({ "Section": "", "Field": "Food Allergy Severity", "OD / Value": fv('allergy-food-severity'), "OS": "" });
    data.push({ "Section": "", "Field": "Food Allergy Triggers", "OD / Value": fv('allergy-food-note'), "OS": "" });
    // Dynamic medications
    const medCards = document.querySelectorAll('#medications-list .medication-card');
    if (medCards.length > 0) {
        medCards.forEach((card, i) => {
            const nameI = card.querySelector('.med-name')?.value || '----';
            const indI  = card.querySelector('.med-indication')?.value || '----';
            const routeI = card.querySelector('.med-route')?.value || '----';
            const timingI = card.querySelector('.med-timing')?.value || '----';
            const durI = card.querySelector('.med-duration')?.value || '----';
            data.push({ "Section": "", "Field": `Medication ${i+1}`, "OD / Value": `${nameI} | ${indI} | ${routeI} | ${timingI} | ${durI}`, "OS": "" });
        });
    } else {
        data.push({ "Section": "", "Field": "Medication History", "OD / Value": "----", "OS": "" });
    }
    data.push({ "Section": "", "Field": "", "OD / Value": "", "OS": "" });

    // ── Section 4: Refraction History ─────────────────────────────────────────
    data.push({ "Section": "REFRACTION HISTORY", "Field": "", "OD / Value": "", "OS": "" });
    const noPGP = document.getElementById('no-pgp-checkbox')?.checked;
    data.push({ "Section": "", "Field": "No PGP (checkbox)", "OD / Value": noPGP ? 'Yes' : 'No', "OS": "" });
    data.push({ "Section": "", "Field": "PGP — SPH", "OD / Value": noPGP ? 'No PGP' : fv('pgp-od-sph'), "OS": noPGP ? 'No PGP' : fv('pgp-os-sph') });
    data.push({ "Section": "", "Field": "PGP — CYL", "OD / Value": noPGP ? '----' : fv('pgp-od-cyl'), "OS": noPGP ? '----' : fv('pgp-os-cyl') });
    data.push({ "Section": "", "Field": "PGP — AXIS", "OD / Value": noPGP ? '----' : fv('pgp-od-axis'), "OS": noPGP ? '----' : fv('pgp-os-axis') });
    data.push({ "Section": "", "Field": "PGP — ADD", "OD / Value": noPGP ? '----' : fv('pgp-od-add'), "OS": noPGP ? '----' : fv('pgp-os-add') });
    // VA Table
    data.push({ "Section": "", "Field": "VA Unaided — Distance", "OD / Value": fv('va-unaided-dist-od'), "OS": fv('va-unaided-dist-os') });
    data.push({ "Section": "", "Field": "VA Unaided — Near", "OD / Value": fv('va-unaided-near-od'), "OS": fv('va-unaided-near-os') });
    data.push({ "Section": "", "Field": "VA with PGP — Distance", "OD / Value": fv('va-pgp-dist-od'), "OS": fv('va-pgp-dist-os') });
    data.push({ "Section": "", "Field": "VA with PGP — Near", "OD / Value": fv('va-pgp-near-od'), "OS": fv('va-pgp-near-os') });
    data.push({ "Section": "", "Field": "VA with PH — Distance", "OD / Value": fv('va-ph-dist-od'), "OS": fv('va-ph-dist-os') });
    data.push({ "Section": "", "Field": "VA with PH — Near", "OD / Value": fv('va-ph-near-od'), "OS": fv('va-ph-near-os') });
    data.push({ "Section": "", "Field": "Chart Type (Distance)", "OD / Value": fv('va-chart-type-dist'), "OS": "" });
    data.push({ "Section": "", "Field": "Chart Type (Near)", "OD / Value": fv('va-chart-type-near'), "OS": "" });
    data.push({ "Section": "", "Field": "", "OD / Value": "", "OS": "" });

    // ── Section 5: Objective Refraction ───────────────────────────────────────
    data.push({ "Section": "OBJECTIVE REFRACTION (Retinoscopy)", "Field": "", "OD / Value": "", "OS": "" });
    data.push({ "Section": "", "Field": "SPH", "OD / Value": fv('obj-od-sph'), "OS": fv('obj-os-sph') });
    data.push({ "Section": "", "Field": "CYL", "OD / Value": fv('obj-od-cyl'), "OS": fv('obj-os-cyl') });
    data.push({ "Section": "", "Field": "AXIS", "OD / Value": fv('obj-od-axis'), "OS": fv('obj-os-axis') });
    data.push({ "Section": "", "Field": "Nature of Reflex", "OD / Value": fv('obj-od-reflex'), "OS": fv('obj-os-reflex') });
    data.push({ "Section": "", "Field": "", "OD / Value": "", "OS": "" });

    // ── Section 6: Subjective Refraction ──────────────────────────────────────
    data.push({ "Section": "SUBJECTIVE REFRACTION", "Field": "", "OD / Value": "", "OS": "" });
    data.push({ "Section": "", "Field": "Distance — SPH", "OD / Value": fv('subj-od-sph'), "OS": fv('subj-os-sph') });
    data.push({ "Section": "", "Field": "Distance — CYL", "OD / Value": fv('subj-od-cyl'), "OS": fv('subj-os-cyl') });
    data.push({ "Section": "", "Field": "Distance — AXIS", "OD / Value": fv('subj-od-axis'), "OS": fv('subj-os-axis') });
    data.push({ "Section": "", "Field": "Distance — V.A.", "OD / Value": fv('subj-od-va'), "OS": fv('subj-os-va') });
    data.push({ "Section": "", "Field": "Near — ADD", "OD / Value": fv('subj-od-add'), "OS": fv('subj-os-add') });
    data.push({ "Section": "", "Field": "Near — V.A.", "OD / Value": fv('subj-od-nva'), "OS": fv('subj-os-nva') });
    data.push({ "Section": "", "Field": "Refining — Fogging", "OD / Value": fv('refine-od-fogging'), "OS": fv('refine-os-fogging') });
    data.push({ "Section": "", "Field": "Refining — Duochrome", "OD / Value": fv('refine-od-duochrome'), "OS": fv('refine-os-duochrome') });
    data.push({ "Section": "", "Field": "JCC", "OD / Value": fv('refine-od-jcc'), "OS": fv('refine-os-jcc') });
    data.push({ "Section": "", "Field": "Binocular Balancing", "OD / Value": fv('refine-od-binbal'), "OS": fv('refine-os-binbal') });
    data.push({ "Section": "", "Field": "", "OD / Value": "", "OS": "" });

    // ── Section 7: Diagnosis & Clinical Actions ────────────────────────────────
    data.push({ "Section": "DIAGNOSIS & CLINICAL ACTIONS", "Field": "", "OD / Value": "", "OS": "" });
    data.push({ "Section": "", "Field": "Optometrist Name", "OD / Value": fv('dr-optom'), "OS": "" });
    data.push({ "Section": "", "Field": "Ophthalmologist Name", "OD / Value": fv('dr-ophthal'), "OS": "" });
    data.push({ "Section": "", "Field": "Remarks / Diagnosis", "OD / Value": fv('diag'), "OS": "" });
    data.push({ "Section": "", "Field": "Prescription / Advice", "OD / Value": fv('advice'), "OS": "" });
    data.push({ "Section": "", "Field": "Report Generated", "OD / Value": new Date().toLocaleString(), "OS": "" });

    // ── Build worksheet ────────────────────────────────────────────────────────
    const ws = XLSX.utils.json_to_sheet(data, { header: ["Section", "Field", "OD / Value", "OS"] });

    // Column widths
    ws['!cols'] = [{ wch: 36 }, { wch: 32 }, { wch: 28 }, { wch: 20 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Patient History");

    const name = document.getElementById('name')?.value.trim() || 'Patient';
    const date = new Date().toISOString().split('T')[0];
    const filename = `OptoRecord_History_${name.replace(/\s+/g, '_')}_${date}.xlsx`;
    XLSX.writeFile(wb, filename);
}

const exportExcel = exportToExcel;

// ── Report Population ─────────────────────────────────────────────────────────
function populateReportData() {
    const reportDate = document.getElementById('report-date');
    if (reportDate) reportDate.textContent = `Date: ${new Date().toLocaleDateString()} | ${new Date().toLocaleTimeString()}`;

    const nameEl = document.getElementById('name');
    const rName = document.getElementById('r-name');
    if (rName) rName.textContent = nameEl ? nameEl.value || 'N/A' : 'N/A';

    const mrdEl = document.getElementById('mrd');
    const rMrd = document.getElementById('r-mrd');
    if (rMrd) rMrd.textContent = mrdEl ? mrdEl.value || 'N/A' : 'N/A';

    const ageEl = document.getElementById('age');
    const sexEl = document.getElementById('sex');
    const rAgeSex = document.getElementById('r-age-sex');
    if (rAgeSex) rAgeSex.textContent = `${ageEl ? ageEl.value || '--' : '--'}Y / ${sexEl ? sexEl.value || '--' : '--'}`;

    const occEl = document.getElementById('occupation');
    const rOcc = document.getElementById('r-occ');
    if (rOcc) rOcc.textContent = occEl ? occEl.value || 'N/A' : 'N/A';

    const phoneEl = document.getElementById('phone');
    const rPhone = document.getElementById('r-phone');
    if (rPhone) rPhone.textContent = phoneEl ? phoneEl.value || 'N/A' : 'N/A';

    const ccTags = [...state.active_tags.cc];
    const customCC = document.getElementById('custom-cc')?.value.trim();
    if (customCC) ccTags.push(customCC);
    const cc = ccTags.join(', ') || 'None';

    const durEl = document.getElementById('cc-duration');
    const dur = durEl ? durEl.value : '';
    const rCc = document.getElementById('r-cc');
    if (rCc) rCc.textContent = `${cc}${dur ? ` (${dur})` : ''}`;

    const ocularHist = [...state.active_tags.vc, ...state.active_tags.surg, ...state.active_tags.trauma]
        .filter(v => v !== 'None' && v !== 'Not Aware').join(', ');
    const medHist = state.active_tags.med.filter(v => v !== 'Not Aware').join(', ');
    const rHistory = document.getElementById('r-history');
    if (rHistory) rHistory.textContent = `Ocular: ${ocularHist || 'None'} | Systemic: ${medHist || 'None'}`;

    // Refraction History printable data population
    const noPGP = document.getElementById('no-pgp-checkbox')?.checked;

    const pgpOdSph = noPGP ? 'No PGP' : (document.getElementById('pgp-od-sph')?.value || '0.00');
    const pgpOdCyl = noPGP ? '-' : (document.getElementById('pgp-od-cyl')?.value || '0.00');
    const pgpOdAxis = noPGP ? '-' : (document.getElementById('pgp-od-axis')?.value || '0°');
    const pgpOdAdd = noPGP ? '-' : (document.getElementById('pgp-od-add')?.value || '0.00');

    const pgpOsSph = noPGP ? 'No PGP' : (document.getElementById('pgp-os-sph')?.value || '0.00');
    const pgpOsCyl = noPGP ? '-' : (document.getElementById('pgp-os-cyl')?.value || '0.00');
    const pgpOsAxis = noPGP ? '-' : (document.getElementById('pgp-os-axis')?.value || '0°');
    const pgpOsAdd = noPGP ? '-' : (document.getElementById('pgp-os-add')?.value || '0.00');

    const vaAided = document.getElementById('va-aided-status')?.value || '-';
    const vaChart = document.getElementById('va-chart-type')?.value || '-';

    const vaOdVal = document.getElementById('va-od-val')?.value || '-';
    const vaOdPh = document.getElementById('va-od-ph')?.value || '-';
    const vaOsVal = document.getElementById('va-os-val')?.value || '-';
    const vaOsPh = document.getElementById('va-os-ph')?.value || '-';

    if (document.getElementById('r-pgp-od-sph')) document.getElementById('r-pgp-od-sph').textContent = pgpOdSph;
    if (document.getElementById('r-pgp-od-cyl')) document.getElementById('r-pgp-od-cyl').textContent = pgpOdCyl;
    if (document.getElementById('r-pgp-od-axis')) document.getElementById('r-pgp-od-axis').textContent = pgpOdAxis;
    if (document.getElementById('r-pgp-od-add')) document.getElementById('r-pgp-od-add').textContent = pgpOdAdd;

    if (document.getElementById('r-pgp-os-sph')) document.getElementById('r-pgp-os-sph').textContent = pgpOsSph;
    if (document.getElementById('r-pgp-os-cyl')) document.getElementById('r-pgp-os-cyl').textContent = pgpOsCyl;
    if (document.getElementById('r-pgp-os-axis')) document.getElementById('r-pgp-os-axis').textContent = pgpOsAxis;
    if (document.getElementById('r-pgp-os-add')) document.getElementById('r-pgp-os-add').textContent = pgpOsAdd;

    if (document.getElementById('r-va-aided-status')) document.getElementById('r-va-aided-status').textContent = vaAided;
    if (document.getElementById('r-va-chart-type')) document.getElementById('r-va-chart-type').textContent = vaChart;

    if (document.getElementById('r-va-od-val')) document.getElementById('r-va-od-val').textContent = vaOdVal;
    if (document.getElementById('r-va-od-ph')) document.getElementById('r-va-od-ph').textContent = vaOdPh;
    if (document.getElementById('r-va-os-val')) document.getElementById('r-va-os-val').textContent = vaOsVal;
    if (document.getElementById('r-va-os-ph')) document.getElementById('r-va-os-ph').textContent = vaOsPh;

    const rFields = ['r-acc-od-sph','r-acc-od-cyl','r-acc-od-axis','r-acc-od-va',
                     'r-acc-os-sph','r-acc-os-cyl','r-acc-os-axis','r-acc-os-va'];
    const srcFields = ['acc-od-sph','acc-od-cyl','acc-od-axis','acc-od-va',
                       'acc-os-sph','acc-os-cyl','acc-os-axis','acc-os-va'];
    rFields.forEach((fId, i) => {
        const rEl = document.getElementById(fId);
        const srcEl = document.getElementById(srcFields[i]);
        if (rEl) rEl.textContent = srcEl ? srcEl.value || '-' : '-';
    });

    const diagEl = document.getElementById('diag');
    const rDiag = document.getElementById('r-diag');
    if (rDiag) rDiag.textContent = diagEl ? diagEl.value || 'No diagnosis recorded' : 'No diagnosis recorded';

    const adviceEl = document.getElementById('advice');
    const rAdvice = document.getElementById('r-advice');
    if (rAdvice) rAdvice.textContent = adviceEl ? adviceEl.value || 'No advice recorded' : 'No advice recorded';

    const optomEl = document.getElementById('dr-optom');
    const ophthalEl = document.getElementById('dr-ophthal');
    const rClinician = document.getElementById('r-clinician');
    if (rClinician) rClinician.textContent = (optomEl?.value || ophthalEl?.value || 'Attending Optometrist');

    // Clinical Examination Population
    const iopOd = document.getElementById('iop-od')?.value || '-';
    const iopOs = document.getElementById('iop-os')?.value || '-';
    const iopMeth = document.getElementById('iop-method')?.value || '-';
    if (document.getElementById('r-iop-od')) document.getElementById('r-iop-od').textContent = iopOd;
    if (document.getElementById('r-iop-os')) document.getElementById('r-iop-os').textContent = iopOs;
    if (document.getElementById('r-iop-method')) document.getElementById('r-iop-method').textContent = iopMeth;

    const eom = document.getElementById('eom')?.value || 'Normal';
    const pupils = document.getElementById('pupils')?.value || 'PERRLA';
    if (document.getElementById('r-eom')) document.getElementById('r-eom').textContent = eom;
    if (document.getElementById('r-pupils')) document.getElementById('r-pupils').textContent = pupils;

    // SLE & Fundus (Tags + Inputs)
    const sleOd = [...state.active_tags.sle_od, document.getElementById('sle-od-cornea')?.value, document.getElementById('sle-od-lens')?.value].filter(v => v && v !== 'Clear').join(', ') || 'Clear';
    const sleOs = [...state.active_tags.sle_os, document.getElementById('sle-os-cornea')?.value, document.getElementById('sle-os-lens')?.value].filter(v => v && v !== 'Clear').join(', ') || 'Clear';
    if (document.getElementById('r-sle-od')) document.getElementById('r-sle-od').textContent = sleOd;
    if (document.getElementById('r-sle-os')) document.getElementById('r-sle-os').textContent = sleOs;

    const fundusOd = [...state.active_tags.fundus_od, document.getElementById('fundus-od-disc')?.value].filter(v => v && v !== 'Clear').join(', ') || 'Normal';
    const fundusOs = [...state.active_tags.fundus_os, document.getElementById('fundus-os-disc')?.value].filter(v => v && v !== 'Clear').join(', ') || 'Normal';
    if (document.getElementById('r-fundus-od')) document.getElementById('r-fundus-od').textContent = fundusOd;
    if (document.getElementById('r-fundus-os')) document.getElementById('r-fundus-os').textContent = fundusOs;
}

// ── Print ─────────────────────────────────────────────────────────────────────
function printRecord() {
    populateReportData();
    const reportEl = document.getElementById("report");
    if (!reportEl) return;

    const content = reportEl.innerHTML;
    const styles = Array.from(document.querySelectorAll('style')).map(s => s.innerHTML).join('\n');
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .map(link => `<link rel="stylesheet" href="${link.href}">`)
        .join("\n");

    const win = window.open('', '', 'width=900,height=650');
    if (!win) {
        alert("The Print Preview window was blocked by your browser. Please allow popups for this clinical tool to enable record printing.");
        return;
    }

    // BUG FIX #5: Split the closing </script> tag so the HTML parser doesn't
    // terminate the enclosing script block prematurely.
    win.document.write(`
        <html>
        <head>
            <title>Print Clinical Record</title>
            ${links}
            <style>
                body { font-family: 'Inter', Arial, sans-serif; padding: 20mm; background: white !important; }
                ${styles}
                #report { position: static; left: 0; top: 0; width: 100%; display: block; background: white !important; color: black !important; }
            </style>
        </head>
        <body>
            <div id="report">${content}</div>
            <script>
                window.onload = () => {
                    setTimeout(() => { window.print(); window.close(); }, 500);
                };
            ${'<'}/script>
        </body>
        </html>
    `);
    win.document.close();
}

const printSection = printRecord;

function navigateToDoc() {
    window.location.href = "documentation-hub.html";
}

// ── PDF Export ────────────────────────────────────────────────────────────────
function generatePDF() {
    // Helper: get value or '----'
    const fv = (id) => {
        const el = document.getElementById(id);
        if (!el) return '----';
        return (el.value && el.value.trim()) ? el.value.trim() : '----';
    };
    const ft = (group) => {
        const tags = state.active_tags[group];
        return (tags && tags.length > 0) ? tags.join(', ') : '----';
    };

    const name     = fv('name');
    const mrd      = fv('mrd');
    const examDate = fv('examdate');
    const age      = fv('age');
    const sex      = fv('sex');
    const occ      = fv('occupation');
    const phone    = fv('phone');

    const noPGP = document.getElementById('no-pgp-checkbox')?.checked;
    const pgpStatus = noPGP ? 'No PGP Reported' : '';

    // Dynamic medications
    let medsHtml = '';
    const medCards = document.querySelectorAll('#medications-list .medication-card');
    if (medCards.length > 0) {
        medsHtml = '<table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:4px;">' +
            '<tr style="background:#f0f4ff;"><th style="border:1px solid #ddd;padding:4px;">Medication</th><th style="border:1px solid #ddd;padding:4px;">Indication</th><th style="border:1px solid #ddd;padding:4px;">Route</th><th style="border:1px solid #ddd;padding:4px;">Timing</th><th style="border:1px solid #ddd;padding:4px;">Duration</th></tr>';
        medCards.forEach(card => {
            const n = card.querySelector('.med-name')?.value || '----';
            const ind = card.querySelector('.med-indication')?.value || '----';
            const r = card.querySelector('.med-route')?.value || '----';
            const t = card.querySelector('.med-timing')?.value || '----';
            const d = card.querySelector('.med-duration')?.value || '----';
            medsHtml += `<tr><td style="border:1px solid #ddd;padding:4px;">${n}</td><td style="border:1px solid #ddd;padding:4px;">${ind}</td><td style="border:1px solid #ddd;padding:4px;">${r}</td><td style="border:1px solid #ddd;padding:4px;">${t}</td><td style="border:1px solid #ddd;padding:4px;">${d}</td></tr>`;
        });
        medsHtml += '</table>';
    } else {
        medsHtml = '<span style="color:#999;">----</span>';
    }

    const row = (label, od, os) => `
        <tr>
            <td style="border:1px solid #e5e7eb;padding:5px 8px;font-weight:600;color:#374151;width:28%;font-size:11px;">${label}</td>
            <td style="border:1px solid #e5e7eb;padding:5px 8px;text-align:center;font-size:11px;${od==='----'?'color:#bbb;':''}">${od}</td>
            <td style="border:1px solid #e5e7eb;padding:5px 8px;text-align:center;font-size:11px;${os==='----'?'color:#bbb;':''}">${os}</td>
        </tr>`;

    const field = (label, val) => `
        <tr>
            <td style="width:40%;padding:4px 8px;font-weight:600;color:#6b7280;font-size:11px;">${label}</td>
            <td style="padding:4px 8px;font-size:11px;${val==='----'?'color:#bbb;':''}">${val}</td>
        </tr>`;

    const sectionTitle = (title) => `
        <h3 style="font-size:13px;color:#1e40af;border-bottom:2px solid #3b82f6;padding-bottom:4px;margin:18px 0 8px 0;text-transform:uppercase;letter-spacing:0.05em;">${title}</h3>`;

    const eyeTable = (title, rows) => `
        <p style="font-size:11px;font-weight:700;color:#374151;margin:8px 0 4px 0;">${title}</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
            <tr style="background:#f0f4ff;">
                <th style="border:1px solid #e5e7eb;padding:5px 8px;text-align:left;font-size:11px;width:28%;">Parameter</th>
                <th style="border:1px solid #e5e7eb;padding:5px 8px;text-align:center;font-size:11px;">OD (Right)</th>
                <th style="border:1px solid #e5e7eb;padding:5px 8px;text-align:center;font-size:11px;">OS (Left)</th>
            </tr>
            ${rows}
        </table>`;

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <title>OptoRecord — Patient History Report</title>
        <style>
            @page { size: A4; margin: 15mm; }
            body { font-family: Arial, sans-serif; color: #111827; font-size: 12px; background: white; margin: 0; padding: 20px; }
            table { border-collapse: collapse; }
            .info-table { width: 100%; }
            .info-table td { padding: 3px 8px; font-size: 11px; }
        </style>
    </head>
    <body>

    <!-- Header -->
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1e40af;padding-bottom:12px;margin-bottom:6px;">
        <div>
            <div style="font-size:20px;font-weight:700;color:#1e40af;letter-spacing:-0.5px;">OptoRecord <span style="color:#6366f1;">Pro</span></div>
            <div style="font-size:11px;color:#6b7280;margin-top:2px;">Professional Optometric Clinical Record</div>
        </div>
        <div style="text-align:right;font-size:11px;color:#6b7280;">
            <div>Report Date: ${new Date().toLocaleDateString()}</div>
            <div>Time: ${new Date().toLocaleTimeString()}</div>
            <div style="margin-top:4px;font-weight:600;color:#374151;">MRD: ${mrd}</div>
        </div>
    </div>

    ${sectionTitle('01 — Patient Information')}
    <table class="info-table" style="margin-bottom:2px;">
        <tr>
            ${field('Patient Name', name)}
            ${field('Date of Exam', examDate)}
        </tr>
        <tr>
            ${field('Age', age)}
            ${field('Sex', sex)}
        </tr>
        <tr>
            ${field('Occupation', occ)}
            ${field('Phone No.', phone)}
        </tr>
    </table>

    ${sectionTitle('02 — Chief Complaint')}
    <table class="info-table">
        <tr>${field('Primary Complaints', ft('cc'))}</tr>
        <tr>${field('Other Complaint', fv('custom-cc'))}</tr>
        <tr>${field('Duration', fv('cc-duration'))}</tr>
        <tr>${field('Vision Type', fv('cc-vision-type'))}</tr>
        <tr>${field('Eye Affected', fv('cc-eye'))}</tr>
        <tr>${field('Onset', fv('cc-onset'))}</tr>
        <tr>${field('Associated Symptoms', ft('sym'))}</tr>
        <tr>${field('Other Symptoms', fv('custom-sym'))}</tr>
    </table>

    ${sectionTitle('03 — Clinical History')}
    <table class="info-table">
        <tr>${field('Vision Correction', ft('vc'))}</tr>
        <tr>${field('Lens Type', fv('vc-lens-type'))}</tr>
        <tr>${field('Patient Consultation', fv('patient-consultation'))}</tr>
        <tr>${field('Ocular Surgeries', ft('surg'))}</tr>
        <tr>${field('Trauma History', ft('trauma'))}</tr>
        <tr>${field('DM Medication Duration', fv('med-dm-dur'))}</tr>
        <tr>${field('Drug Allergy Severity', fv('allergy-drug-severity'))}</tr>
        <tr>${field('Drug Allergy Triggers', fv('allergy-drug-note'))}</tr>
        <tr>${field('Food Allergy Severity', fv('allergy-food-severity'))}</tr>
        <tr>${field('Food Allergy Triggers', fv('allergy-food-note'))}</tr>
    </table>
    <p style="font-size:11px;font-weight:700;color:#374151;margin:8px 0 4px 0;">Medication History</p>
    ${medsHtml}

    ${sectionTitle('04 — Refraction History')}
    <p style="font-size:11px;margin:0 0 6px 0;"><strong>PGP Status:</strong> ${noPGP ? '<span style="color:#ef4444;font-weight:700;">No PGP Reported</span>' : '<span style="color:#10b981;">PGP Available</span>'}</p>
    ${eyeTable('Previous Glasses Prescription (PGP)',
        row('SPH', noPGP?'No PGP':fv('pgp-od-sph'), noPGP?'No PGP':fv('pgp-os-sph')) +
        row('CYL', noPGP?'----':fv('pgp-od-cyl'), noPGP?'----':fv('pgp-os-cyl')) +
        row('AXIS', noPGP?'----':fv('pgp-od-axis'), noPGP?'----':fv('pgp-os-axis')) +
        row('ADD', noPGP?'----':fv('pgp-od-add'), noPGP?'----':fv('pgp-os-add'))
    )}
    ${eyeTable('Visual Acuity',
        row('Unaided — Distance', fv('va-unaided-dist-od'), fv('va-unaided-dist-os')) +
        row('Unaided — Near', fv('va-unaided-near-od'), fv('va-unaided-near-os')) +
        row('VA with PGP — Distance', fv('va-pgp-dist-od'), fv('va-pgp-dist-os')) +
        row('VA with PGP — Near', fv('va-pgp-near-od'), fv('va-pgp-near-os')) +
        row('VA with PH — Distance', fv('va-ph-dist-od'), fv('va-ph-dist-os')) +
        row('VA with PH — Near', fv('va-ph-near-od'), fv('va-ph-near-os'))
    )}
    <table class="info-table">
        <tr>${field('Chart Type (Distance)', fv('va-chart-type-dist'))}</tr>
        <tr>${field('Chart Type (Near)', fv('va-chart-type-near'))}</tr>
    </table>

    ${sectionTitle('05 — Objective Refraction')}
    ${eyeTable('Retinoscopy',
        row('SPH', fv('obj-od-sph'), fv('obj-os-sph')) +
        row('CYL', fv('obj-od-cyl'), fv('obj-os-cyl')) +
        row('AXIS', fv('obj-od-axis'), fv('obj-os-axis')) +
        row('Nature of Reflex', fv('obj-od-reflex'), fv('obj-os-reflex'))
    )}

    ${sectionTitle('06 — Subjective Refraction')}
    ${eyeTable('Subjective Acceptance — Distance',
        row('SPH', fv('subj-od-sph'), fv('subj-os-sph')) +
        row('CYL', fv('subj-od-cyl'), fv('subj-os-cyl')) +
        row('AXIS', fv('subj-od-axis'), fv('subj-os-axis')) +
        row('V.A.', fv('subj-od-va'), fv('subj-os-va'))
    )}
    ${eyeTable('Subjective Acceptance — Near',
        row('ADD', fv('subj-od-add'), fv('subj-os-add')) +
        row('V.A.', fv('subj-od-nva'), fv('subj-os-nva'))
    )}
    ${eyeTable('Refining Procedures',
        row('Fogging', fv('refine-od-fogging'), fv('refine-os-fogging')) +
        row('Duochrome', fv('refine-od-duochrome'), fv('refine-os-duochrome')) +
        row('JCC', fv('refine-od-jcc'), fv('refine-os-jcc')) +
        row('Binocular Balancing', fv('refine-od-binbal'), fv('refine-os-binbal'))
    )}

    ${sectionTitle('07 — Diagnosis & Clinical Actions')}
    <table class="info-table">
        <tr>${field('Optometrist', fv('dr-optom'))}</tr>
        <tr>${field('Ophthalmologist', fv('dr-ophthal'))}</tr>
        <tr>${field('Remarks / Diagnosis', fv('diag'))}</tr>
        <tr>${field('Prescription / Advice', fv('advice'))}</tr>
    </table>

    <!-- Footer -->
    <div style="margin-top:28px;border-top:1px solid #e5e7eb;padding-top:10px;display:flex;justify-content:space-between;font-size:10px;color:#9ca3af;">
        <span>OptoRecord Pro — Clinical Intelligence Platform</span>
        <span>Generated: ${new Date().toLocaleString()}</span>
        <span>Clinician Signature: ____________________</span>
    </div>

    </body>
    </html>`;

    // Open in new window and print / save as PDF
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
        alert("Popup blocked! Please allow popups for this site to download the PDF.");
        return;
    }
    win.document.write(htmlContent);
    win.document.close();
    win.onload = () => {
        setTimeout(() => {
            win.focus();
            win.print(); // Browser "Save as PDF" dialog handles the download
        }, 400);
    };
}

const downloadPDF = generatePDF;

// ── Draft Storage ─────────────────────────────────────────────────────────────
function saveDraft() {
    const formData = {};
    document.querySelectorAll('input, select, textarea').forEach(el => {
        if (el.id) {
            if (el.type === 'checkbox') {
                formData[el.id] = el.checked;
            } else {
                formData[el.id] = el.value;
            }
        }
    });
    const pageName = window.location.pathname.split('/').pop() || '';
    let currentModule = 'history';
    if (pageName.includes('refraction')) currentModule = 'refraction';
    if (pageName.includes('examination') || pageName.includes('exam')) currentModule = 'exam';
    localStorage.setItem(`opto-draft-${currentModule}`, JSON.stringify({ formData, tags: state.active_tags }));
}

function loadDraft() {
    const pageName = window.location.pathname.split('/').pop() || '';
    let currentModule = 'history';
    if (pageName.includes('refraction')) currentModule = 'refraction';
    if (pageName.includes('examination') || pageName.includes('exam')) currentModule = 'exam';

    const raw = localStorage.getItem(`opto-draft-${currentModule}`);
    if (!raw) return;

    // BUG FIX #6: Wrap JSON.parse in try/catch to handle corrupted localStorage data.
    let draft;
    try {
        draft = JSON.parse(raw);
    } catch (e) {
        console.warn('Corrupted draft data in localStorage. Clearing.', e);
        localStorage.removeItem(`opto-draft-${currentModule}`);
        return;
    }

    for (const [id, val] of Object.entries(draft.formData || {})) {
        const el = document.getElementById(id);
        if (el) {
            if (el.type === 'checkbox') {
                el.checked = val;
                // Dispatch change event to trigger handlers like toggleNoPGP
                el.dispatchEvent(new Event('change'));
            } else {
                el.value = val;
            }
        }
    }

    state.active_tags = draft.tags || {};

    document.querySelectorAll('.tag').forEach(tag => {
        const text = tag.textContent.trim();
        for (let group in state.active_tags) {
            if (Array.isArray(state.active_tags[group]) && state.active_tags[group].includes(text)) {
                tag.classList.add('active');
            }
        }
    });

    updateProgress();
    updateLiveSummary();
    updateSaveButtonsState();
}

// ── MRD Auto-Generation Utility ───────────────────────────────────────────────
function generateMRD() {
    const mrdEl = document.getElementById('mrd');
    if (mrdEl) {
        const rand = Math.floor(100000 + Math.random() * 900000);
        mrdEl.value = `MRD-${rand}`;
        saveDraft();
        updateProgress();
        updateLiveSummary();
    }
}



// ── PGP Toggle Helper ─────────────────────────────────────────────────────────
function toggleNoPGP() {
    const isChecked = document.getElementById('no-pgp-checkbox')?.checked;
    
    ['pgp-od-sph', 'pgp-od-cyl', 'pgp-od-axis', 'pgp-od-add',
     'pgp-os-sph', 'pgp-os-cyl', 'pgp-os-axis', 'pgp-os-add'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.disabled = isChecked;
            if (isChecked) {
                el.value = 'No PGP';
                el.style.opacity = '0.5';
            } else {
                el.value = '';
                el.style.opacity = '1';
            }
        }
    });


    saveDraft();
    updateProgress();
    updateLiveSummary();
}

// ── Share Record ──────────────────────────────────────────────────────────────
function shareRecord() {
    const nameEl = document.getElementById('name');
    const name = nameEl ? nameEl.value || "Unnamed Patient" : "Unnamed Patient";
    const mrdEl = document.getElementById('mrd');
    const mrd = mrdEl ? mrdEl.value || "N/A" : "N/A";
    const diagEl = document.getElementById('diag');
    const diag = diagEl ? diagEl.value || "No diagnosis recorded" : "No diagnosis recorded";
    const adviceEl = document.getElementById('advice');
    const advice = adviceEl ? adviceEl.value || "No prescription/advice" : "No prescription/advice";

    const shareText = `OptoRecord Pro — Clinical Case Record\n` +
                      `Patient: ${name}\n` +
                      `MRD: ${mrd}\n` +
                      `Diagnosis: ${diag}\n` +
                      `Advice: ${advice}\n\n` +
                      `Saved on OptoRecord Pro Platform.`;

    if (navigator.share) {
        navigator.share({
            title: `OptoRecord: ${name}`,
            text: shareText,
            url: window.location.href
        }).then(() => {
            console.log('Record shared successfully');
        }).catch(err => {
            console.error('Error sharing', err);
        });
    } else {
        // Fallback: Copy to clipboard and show a beautiful premium toast notice!
        navigator.clipboard.writeText(shareText).then(() => {
            // Build a gorgeous notification bubble/toast!
            const toast = document.createElement('div');
            toast.className = 'glass';
            toast.style.position = 'fixed';
            toast.style.bottom = '2rem';
            toast.style.right = '2rem';
            toast.style.padding = '1rem 1.5rem';
            toast.style.borderRadius = '12px';
            toast.style.border = '1px solid var(--accent)';
            toast.style.background = 'rgba(59, 130, 246, 0.1)';
            toast.style.color = 'var(--text)';
            toast.style.fontFamily = 'Inter, sans-serif';
            toast.style.fontSize = '0.9rem';
            toast.style.zIndex = '9999';
            toast.style.display = 'flex';
            toast.style.alignItems = 'center';
            toast.style.gap = '0.5rem';
            toast.style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.3)';
            toast.innerHTML = `<i data-lucide="check-circle" style="color:var(--accent); width:18px;"></i> Case summary copied to clipboard for sharing!`;
            
            document.body.appendChild(toast);
            if (window.lucide) lucide.createIcons();
            
            setTimeout(() => {
                toast.style.transition = 'opacity 0.5s';
                toast.style.opacity = '0';
                setTimeout(() => toast.remove(), 500);
            }, 3000);
        }).catch(err => {
            alert("Could not copy share text: " + err);
        });
    }
}