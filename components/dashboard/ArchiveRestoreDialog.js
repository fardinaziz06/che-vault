import { createElement, removeChildren } from '../../utils/dom.js';
import { getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';

const OVERLAY = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';
const DIALOG = 'width:100%;max-width:460px;max-height:calc(100vh - 40px);overflow-y:auto;background:var(--surface);border:1px solid var(--border2);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:16px;box-shadow:0 12px 32px rgba(0,0,0,0.45);';
const CONTROL = 'font-family:var(--ff-body);font-size:14px;color:var(--text);background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:10px 12px;width:100%;box-sizing:border-box;';
const LABEL = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);display:block;margin-bottom:6px;';
const TEXT = 'font-family:var(--ff-body);font-size:13.5px;color:var(--text2);line-height:1.5;margin:0;';
const BUTTON = 'font-family:var(--ff-body);font-size:13.5px;font-weight:600;border-radius:8px;padding:9px 16px;cursor:pointer;';

export function createArchiveRestoreDialog({ academicStructure = [], folders = [], categoryId, initialYearId = null, initialSemesterId = null, initialFolderId = null, labSectionId = null, onCancel, onConfirm } = {}) {
  const overlay = createElement('div', { attrs: { style: OVERLAY } });
  const dialog = createElement('div', { attrs: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1', style: DIALOG } });
  const close = () => overlay.remove();
  overlay.addEventListener('click', (event) => { if (event.target === overlay) { close(); onCancel?.(); } });
  dialog.addEventListener('keydown', (event) => { if (event.key === 'Escape') { close(); onCancel?.(); } });
  dialog.appendChild(createElement('h3', { attrs: { style: 'font-family:var(--ff-display);font-size:18px;color:var(--text);margin:0;' }, text: 'Choose Restore Location' }));
  dialog.appendChild(createElement('p', { attrs: { style: TEXT }, text: 'Choose where this archived resource should return in the active Vault. Folder placement is optional.' }));

  const year = createElement('select', { attrs: { style: CONTROL } });
  academicStructure.forEach((y) => year.appendChild(createElement('option', { attrs: { value: y.id }, text: getYearDisplayLabel(y.year_number) })));
  if (initialYearId) year.value = initialYearId;
  const semester = createElement('select', { attrs: { style: CONTROL } });
  const lab = createElement('select', { attrs: { style: CONTROL } });
  const folder = createElement('select', { attrs: { style: CONTROL } });
  const isLab = folders.some((f) => f.is_system_folder && f.category_id === categoryId) || Boolean(labSectionId);

  const wrap = (label, control) => { const w = createElement('div'); w.appendChild(createElement('label', { attrs: { style: LABEL }, text: label })); w.appendChild(control); return w; };
  dialog.appendChild(wrap('Academic Year', year));
  dialog.appendChild(wrap('Semester', semester));
  if (isLab) dialog.appendChild(wrap('Lab Section', lab));
  dialog.appendChild(wrap('Folder (optional)', folder));

  const byId = new Map(folders.map((f) => [f.id, f]));
  function belongsToLab(folderRow, sectionId) {
    if (!sectionId) return false;
    let current = folderRow;
    const seen = new Set();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (current.parent_folder_id === sectionId) return true;
      current = byId.get(current.parent_folder_id);
    }
    return false;
  }
  function labelForFolder(folderRow) {
    const parts = [];
    let current = folderRow;
    const seen = new Set();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (!current.is_system_folder) parts.unshift(current.name);
      current = byId.get(current.parent_folder_id);
    }
    return parts.join(' / ');
  }

  function populateSemesters() {
    const y = academicStructure.find((item) => item.id === year.value);
    removeChildren(semester);
    (y?.semesters ?? []).forEach((s) => semester.appendChild(createElement('option', { attrs: { value: s.id }, text: getSemesterDisplayLabel({ ...s, year_number: y?.year_number }) })));
    if (initialSemesterId && [...semester.options].some((o) => o.value === initialSemesterId)) semester.value = initialSemesterId;
    populateLabAndFolders();
  }

  function populateLabAndFolders() {
    removeChildren(folder);
    folder.appendChild(createElement('option', { attrs: { value: '' }, text: '— No folder —' }));
    if (isLab) {
      removeChildren(lab);
      lab.appendChild(createElement('option', { attrs: { value: '' }, text: '— Select a Lab section —' }));
      folders.filter((f) => f.is_system_folder && f.category_id === categoryId).sort((a, b) => a.name.localeCompare(b.name)).forEach((f) => lab.appendChild(createElement('option', { attrs: { value: f.id }, text: f.name })));
      const initialLab = (labSectionId && byId.has(labSectionId)) ? labSectionId : null;
      if (initialLab) lab.value = initialLab;
    }

    const sectionId = isLab ? (lab.value || null) : null;
    const candidates = folders.filter((f) => (
      !f.is_system_folder
      && f.category_id === categoryId
      && f.academic_year_id === year.value
      && f.semester_id === semester.value
      && (isLab ? belongsToLab(f, sectionId) : (f.parent_folder_id === null || byId.has(f.parent_folder_id)))
    )).sort((a, b) => labelForFolder(a).localeCompare(labelForFolder(b)));
    candidates.forEach((f) => folder.appendChild(createElement('option', { attrs: { value: f.id }, text: labelForFolder(f) })));
    if (initialFolderId && candidates.some((f) => f.id === initialFolderId)) folder.value = initialFolderId;
  }

  year.addEventListener('change', populateSemesters);
  semester.addEventListener('change', populateLabAndFolders);
  if (isLab) lab.addEventListener('change', populateLabAndFolders);
  populateSemesters();

  const footer = createElement('div', { attrs: { style: 'display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;' } });
  const cancel = createElement('button', { attrs: { type: 'button', style: `${BUTTON}background:transparent;border:1px solid var(--border2);color:var(--text2);` }, text: 'Cancel' });
  const confirm = createElement('button', { attrs: { type: 'button', style: `${BUTTON}background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);` }, text: 'Restore' });
  cancel.addEventListener('click', () => { close(); onCancel?.(); });
  confirm.addEventListener('click', () => {
    const y = academicStructure.find((item) => item.id === year.value);
    const s = y?.semesters?.find((item) => item.id === semester.value);
    if (!y || !s) return;
    close();
    onConfirm?.({ academicYearId: y.id, semesterId: s.id, folderId: folder.value || null, labSectionId: isLab ? (lab.value || null) : null });
  });
  footer.appendChild(cancel); footer.appendChild(confirm); dialog.appendChild(footer); overlay.appendChild(dialog); setTimeout(() => year.focus(), 0); return overlay;
}

export default createArchiveRestoreDialog;
