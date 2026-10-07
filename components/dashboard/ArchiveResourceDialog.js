import { createElement, removeChildren } from '../../utils/dom.js';
import { isNonEmptyString, isAllowedFileType, isValidUrl } from '../../utils/validators.js';
import { formatFileSize, truncate } from '../../utils/formatters.js';
import { getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';

const OVERLAY = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';
const DIALOG = 'width:100%;max-width:560px;max-height:calc(100vh - 40px);overflow-y:auto;background:var(--surface);border:1px solid var(--border2);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:14px;box-shadow:0 12px 32px rgba(0,0,0,0.45);';
const LABEL = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);display:block;margin-bottom:6px;';
const INPUT = 'font-family:var(--ff-body);font-size:14px;color:var(--text);background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:10px 12px;width:100%;box-sizing:border-box;';
const BTN = 'font-family:var(--ff-body);font-size:13.5px;font-weight:600;border-radius:8px;padding:9px 15px;cursor:pointer;';
const DROPZONE = 'display:flex;align-items:center;justify-content:center;width:100%;min-height:92px;box-sizing:border-box;';
const DROPZONE_IDLE = 'border:1px dashed var(--border2);border-radius:10px;background:var(--bg3);color:var(--text2);padding:18px 16px;transition:border-color 0.15s ease,background 0.15s ease,box-shadow 0.15s ease;';
const DROPZONE_ACTIVE = 'border:1px solid var(--teal);border-radius:10px;background:rgba(93,202,165,0.10);color:var(--text);padding:18px 16px;box-shadow:0 0 0 3px rgba(93,202,165,0.08);';
const DROPZONE_FILLED = 'border:1px solid rgba(93,202,165,0.35);border-radius:10px;background:var(--bg3);color:var(--text);padding:18px 16px;transition:border-color 0.15s ease,background 0.15s ease;';
let seq = 0;

function field(label, control) {
  const wrap = createElement('div');
  wrap.appendChild(createElement('label', { attrs: { style: LABEL }, text: label }));
  wrap.appendChild(control);
  return wrap;
}

export function createArchiveResourceDialog({ batches = [], categories = [], academicStructure = [], archiveFolders = [], initialValues = {}, allowedExtensions = [], allowedExtensionsDisplay = '', onSubmit, onCancel } = {}) {
  seq += 1;
  const overlay = createElement('div', { attrs: { style: OVERLAY } });
  const dialog = createElement('div', { attrs: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1', style: DIALOG } });
  const title = createElement('h3', { attrs: { style: 'font-family:var(--ff-display);font-size:18px;color:var(--text);margin:0;' }, text: 'Upload to Archive' });
  dialog.appendChild(title);
  dialog.appendChild(createElement('p', { attrs: { style: 'font-family:var(--ff-body);font-size:13.5px;color:var(--text2);line-height:1.5;margin:0;' }, text: 'Archive is an independent destination. Folder placement is optional.' }));

  const titleInput = createElement('input', { attrs: { style: INPUT, placeholder: 'Resource title' } });
  titleInput.value = initialValues.title || '';
  dialog.appendChild(field('Title', titleInput));
  const desc = createElement('textarea', { attrs: { style: `${INPUT}min-height:72px;resize:vertical;`, placeholder: 'Description (optional)' } });
  desc.value = initialValues.description || '';
  dialog.appendChild(field('Description', desc));

  const category = createElement('select', { attrs: { style: INPUT } });
  categories.forEach((c) => category.appendChild(createElement('option', { attrs: { value: c.id }, text: c.name })));
  if (initialValues.categoryId) category.value = initialValues.categoryId;
  dialog.appendChild(field('Category', category));

  const year = createElement('select', { attrs: { style: INPUT } });
  academicStructure.forEach((y) => year.appendChild(createElement('option', { attrs: { value: y.id }, text: getYearDisplayLabel(y.year_number) })));
  if (initialValues.academicYearId) year.value = initialValues.academicYearId;
  dialog.appendChild(field('Academic Year', year));
  const semester = createElement('select', { attrs: { style: INPUT } });
  dialog.appendChild(field('Semester', semester));
  const lab = createElement('select', { attrs: { style: INPUT } });
  dialog.appendChild(field('Lab Section', lab));
  const folder = createElement('select', { attrs: { style: INPUT } });
  dialog.appendChild(field('Archive Folder (optional)', folder));

  const subject = createElement('select', { attrs: { style: INPUT } });
  dialog.appendChild(field('Subject (optional)', subject));
  const url = createElement('input', { attrs: { style: INPUT, placeholder: 'https://…' } });
  dialog.appendChild(field('External URL (optional)', url));

  const fileField = createElement('div');
  fileField.appendChild(createElement('label', { attrs: { style: LABEL }, text: `File (${allowedExtensionsDisplay || 'optional when using a URL'})` }));
  const file = createElement('input', { attrs: { type: 'file', accept: allowedExtensions.map((x) => `.${x}`).join(','), hidden: '', tabindex: '-1', 'aria-hidden': 'true' } });
  const dropzone = createElement('div', { attrs: { role: 'button', tabindex: '0', 'aria-label': 'Choose a file or drop one here', style: `${DROPZONE}${DROPZONE_IDLE}` } });
  const dropzoneContent = createElement('div', { attrs: { style: 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;text-align:center;' } });
  dropzone.appendChild(dropzoneContent);
  fileField.appendChild(dropzone);
  fileField.appendChild(file);
  dialog.appendChild(fileField);

  let selectedFile = null;
  let dragCounter = 0;
  let dragOver = false;

  function renderDropzone() {
    const stateStyle = dragOver ? DROPZONE_ACTIVE : (selectedFile ? DROPZONE_FILLED : DROPZONE_IDLE);
    dropzone.style.cssText = `${DROPZONE}${stateStyle}`;
    removeChildren(dropzoneContent);
    if (selectedFile) {
      const name = createElement('div', { attrs: { style: 'font-family:var(--ff-body);font-size:13.5px;font-weight:600;color:var(--text);max-width:100%;word-break:break-word;' }, text: truncate(selectedFile.name, 52) });
      const meta = createElement('div', { attrs: { style: 'font-family:var(--ff-mono);font-size:11px;color:var(--text3);' }, text: `${Math.max(1, Math.round(selectedFile.size / 1024))} KB` });
      const hint = createElement('div', { attrs: { style: 'font-size:12px;color:var(--text3);' }, text: 'Click to replace or drop another file' });
      dropzoneContent.append(name, meta, hint);
    } else {
      dropzoneContent.append(
        createElement('span', { attrs: { 'aria-hidden': 'true', style: 'font-size:22px;line-height:1;' }, text: '📤' }),
        createElement('div', { attrs: { style: 'font-family:var(--ff-body);font-size:13.5px;color:var(--text2);' }, text: dragOver ? 'Drop your file here' : 'Drag & drop a file here, or click to browse' }),
        createElement('div', { attrs: { style: 'font-family:var(--ff-mono);font-size:10.5px;letter-spacing:0.03em;color:var(--text3);' }, text: allowedExtensionsDisplay || 'Supported file types' }),
      );
    }
  }

  function handleSelectedFile(nextFile) {
    selectedFile = nextFile;
    file.value = '';
    renderDropzone();
  }

  dropzone.addEventListener('click', () => file.click());
  dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); file.click(); }
  });
  file.addEventListener('change', () => {
    const nextFile = file.files?.[0] || null;
    if (nextFile) handleSelectedFile(nextFile);
  });
  dropzone.addEventListener('dragenter', (event) => { event.preventDefault(); dragCounter += 1; dragOver = true; renderDropzone(); });
  dropzone.addEventListener('dragover', (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; });
  dropzone.addEventListener('dragleave', (event) => {
    event.preventDefault();
    dragCounter = Math.max(0, dragCounter - 1);
    if (!dragCounter) { dragOver = false; renderDropzone(); }
  });
  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dragCounter = 0;
    dragOver = false;
    const nextFile = event.dataTransfer?.files?.[0] || null;
    if (nextFile) handleSelectedFile(nextFile); else renderDropzone();
  });
  renderDropzone();
  const status = createElement('p', { attrs: { style: 'font-family:var(--ff-body);font-size:13px;color:var(--red);margin:0;min-height:18px;', role: 'alert' } });
  dialog.appendChild(status);

  let initialized = false;

  function archiveFolderIsUnderLabSection(folderRow, labSectionId) {
    if (!labSectionId) return false;
    const byId = new Map(archiveFolders.map((item) => [item.id, item]));
    let current = folderRow;
    const seen = new Set();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (current.parent_archive_folder_id === labSectionId) return true;
      current = byId.get(current.parent_archive_folder_id);
    }
    return false;
  }

  function archiveFolderPath(folderRow) {
    const byId = new Map(archiveFolders.map((item) => [item.id, item]));
    const path = [];
    let current = folderRow;
    const seen = new Set();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (!current.is_system_folder) path.unshift(current.name);
      current = byId.get(current.parent_archive_folder_id);
    }
    return path.join(' / ');
  }

  function populateSemesters() {
    const y = academicStructure.find((item) => item.id === year.value);
    removeChildren(semester);
    (y?.semesters ?? []).forEach((s) => semester.appendChild(createElement('option', { attrs: { value: s.id }, text: getSemesterDisplayLabel(s) })));
    if (!initialized && initialValues.semesterId && [...semester.options].some((option) => option.value === initialValues.semesterId)) semester.value = initialValues.semesterId;
    populateLabAndFolders();
  }

  function populateLabAndFolders() {
    const categoryRow = categories.find((c) => c.id === category.value);
    const y = academicStructure.find((item) => item.id === year.value);
    const sem = y?.semesters?.find((item) => item.id === semester.value);
    removeChildren(lab); removeChildren(folder); removeChildren(subject);
    lab.appendChild(createElement('option', { attrs: { value: '' }, text: '— Not applicable —' }));
    folder.appendChild(createElement('option', { attrs: { value: '' }, text: '— No folder —' }));
    subject.appendChild(createElement('option', { attrs: { value: '' }, text: '— No subject metadata —' }));
    if (categoryRow?.slug === 'lab') {
      archiveFolders.filter((f) => f.is_system_folder && f.category_id === categoryRow.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach((f) => lab.appendChild(createElement('option', { attrs: { value: f.id }, text: f.name })));
      lab.parentElement.style.display = '';
    } else {
      lab.parentElement.style.display = 'none';
    }

    if (!initialized && initialValues.labSectionId) lab.value = initialValues.labSectionId;
    const selectedLab = categoryRow?.slug === 'lab' ? (lab.value || null) : null;
    const candidates = archiveFolders.filter((f) => (
      !f.is_system_folder
      && f.category_id === categoryRow?.id
      && f.academic_year_id === year.value
      && f.semester_id === semester.value
      && (categoryRow?.slug === 'lab' ? archiveFolderIsUnderLabSection(f, selectedLab) : (f.parent_archive_folder_id === null || archiveFolders.some((candidate) => candidate.id === f.parent_archive_folder_id)))
    )).sort((a, b) => archiveFolderPath(a).localeCompare(archiveFolderPath(b)));
    candidates.forEach((f) => folder.appendChild(createElement('option', { attrs: { value: f.id }, text: archiveFolderPath(f) })));
    if (!initialized && initialValues.archiveFolderId && candidates.some((f) => f.id === initialValues.archiveFolderId)) folder.value = initialValues.archiveFolderId;
    (sem?.subjects ?? []).forEach((s) => subject.appendChild(createElement('option', { attrs: { value: s.id }, text: s.subject_code ? `${s.subject_code} — ${s.name}` : s.name })));
    if (!initialized && initialValues.subjectId) subject.value = initialValues.subjectId;
    initialized = true;
  }

  year.addEventListener('change', populateSemesters);
  semester.addEventListener('change', populateLabAndFolders);
  category.addEventListener('change', populateLabAndFolders);
  populateSemesters();

  const footer = createElement('div', { attrs: { style: 'display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:4px;' } });
  const cancel = createElement('button', { attrs: { type: 'button', style: `${BTN}background:transparent;border:1px solid var(--border2);color:var(--text2);` }, text: 'Cancel' });
  const submit = createElement('button', { attrs: { type: 'button', style: `${BTN}background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);` }, text: 'Upload to Archive' });
  cancel.addEventListener('click', () => { overlay.remove(); onCancel?.(); });
  submit.addEventListener('click', async () => {
    status.textContent = '';
    const selected = selectedFile || null;
    if (!isNonEmptyString(titleInput.value) || !category.value || !year.value || !semester.value) { status.textContent = 'Title, category, academic year, and semester are required.'; return; }
    if (selected && !isAllowedFileType(selected, allowedExtensions)) { status.textContent = `Unsupported file type. Please choose ${allowedExtensionsDisplay}.`; return; }
    if (!selected && !url.value.trim()) { status.textContent = 'Provide a file or an external URL.'; return; }
    if (url.value.trim() && !isValidUrl(url.value.trim())) { status.textContent = 'Enter a valid http:// or https:// URL.'; return; }
    submit.disabled = true; submit.textContent = 'Uploading…';
    try {
      const result = await onSubmit?.({ title: titleInput.value.trim(), description: desc.value.trim(), categoryId: category.value, academicYearId: year.value, semesterId: semester.value, labSectionId: lab.value || null, archiveFolderId: folder.value || null, subjectId: subject.value || null, externalUrl: url.value.trim() || null, file: selected });
      if (result?.success === false) { status.textContent = result.error || 'Upload failed.'; submit.disabled = false; submit.textContent = 'Upload to Archive'; return; }
      overlay.remove();
    } catch (error) { status.textContent = error?.message || 'Upload failed.'; submit.disabled = false; submit.textContent = 'Upload to Archive'; }
  });
  footer.appendChild(cancel); footer.appendChild(submit); dialog.appendChild(footer); overlay.appendChild(dialog); setTimeout(() => titleInput.focus(), 0);
  return overlay;
}
