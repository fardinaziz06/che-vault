import { createElement } from '../../utils/dom.js';

const OVERLAY = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';
const DIALOG = 'width:100%;max-width:440px;background:var(--surface);border:1px solid var(--border2);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:18px;box-shadow:0 12px 32px rgba(0,0,0,0.45);';
const TITLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';
const TEXT = 'font-family:var(--ff-body);font-size:14px;color:var(--text2);line-height:1.5;';
const LABEL = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);display:block;margin-bottom:6px;';
const CONTROL = 'font-family:var(--ff-body);font-size:14px;color:var(--text);background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:10px 12px;width:100%;';
const CANCEL = 'background:transparent;border:1px solid var(--border2);color:var(--text2);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;';
const PRIMARY = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;';
let seq = 0;

export function createFolderDialog({ mode = 'create', initialName = '', parentFolders = [], initialParentId = null, allowTopLevel = true, onCancel, onConfirm } = {}) {
  seq += 1;
  const overlay = createElement('div', { attrs: { style: OVERLAY } });
  const dialog = createElement('div', { attrs: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1', style: DIALOG } });
  const close = () => overlay.remove();
  overlay.addEventListener('click', (event) => { if (event.target === overlay) { close(); onCancel?.(); } });
  dialog.addEventListener('keydown', (event) => { if (event.key === 'Escape') { close(); onCancel?.(); } });

  dialog.appendChild(createElement('h3', { attrs: { style: TITLE }, text: mode === 'create' ? 'Create Folder' : (mode === 'move' ? 'Move Folder' : 'Rename Folder') }));
  dialog.appendChild(createElement('p', { attrs: { style: TEXT }, text: mode === 'create'
    ? 'Create a logical Vault folder for this academic location. This does not create a physical Supabase Storage folder.'
    : mode === 'move'
      ? 'Choose the new parent folder. The folder stays in its current category, academic year, and semester.'
      : 'Rename the folder. Existing resources remain in the same location.' }));

  let nameInput = null;
  if (mode !== 'move') {
    const wrap = createElement('div');
    wrap.appendChild(createElement('label', { attrs: { for: `folder-name-${seq}`, style: LABEL }, text: 'Folder Name' }));
    nameInput = createElement('input', { attrs: { id: `folder-name-${seq}`, type: 'text', maxlength: '120', value: initialName, placeholder: 'e.g. Core Textbooks', style: CONTROL } });
    wrap.appendChild(nameInput);
    dialog.appendChild(wrap);
  }

  let parentSelect = null;
  if (mode === 'move' || parentFolders.length) {
    const wrap = createElement('div');
    wrap.appendChild(createElement('label', { attrs: { for: `folder-parent-${seq}`, style: LABEL }, text: 'Parent Folder' }));
    parentSelect = createElement('select', { attrs: { id: `folder-parent-${seq}`, style: CONTROL } });
    if (allowTopLevel) parentSelect.appendChild(createElement('option', { attrs: { value: '' }, text: 'Top level' }));
    parentFolders.forEach((folder) => parentSelect.appendChild(createElement('option', { attrs: { value: folder.id }, text: folder.name })));
    parentSelect.value = initialParentId || '';
    wrap.appendChild(parentSelect);
    dialog.appendChild(wrap);
  }

  const footer = createElement('div', { attrs: { style: 'display:flex;justify-content:flex-end;gap:10px;' } });
  const cancel = createElement('button', { attrs: { type: 'button', style: CANCEL }, text: 'Cancel' });
  const confirm = createElement('button', { attrs: { type: 'button', style: PRIMARY }, text: mode === 'create' ? 'Create Folder' : mode === 'move' ? 'Move Folder' : 'Save Changes' });
  let submitting = false;
  cancel.addEventListener('click', () => { close(); onCancel?.(); });
  confirm.addEventListener('click', () => {
    if (submitting) return;
    const name = nameInput?.value.trim();
    if (mode !== 'move' && !name) { nameInput?.focus(); return; }
    submitting = true;
    confirm.disabled = true;
    confirm.setAttribute('aria-busy', 'true');
    close();
    onConfirm?.({ name, parentFolderId: parentSelect?.value || null });
  });
  footer.appendChild(cancel);
  footer.appendChild(confirm);
  dialog.appendChild(footer);
  overlay.appendChild(dialog);
  setTimeout(() => (nameInput || parentSelect || confirm).focus(), 0);
  return overlay;
}

export default createFolderDialog;
