import { createElement } from '../../utils/dom.js';

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';
const DIALOG_STYLE = 'width:100%;max-width:480px;max-height:calc(100vh - 40px);overflow-y:auto;background:var(--surface);border:1px solid var(--border2);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:18px;box-shadow:0 12px 32px rgba(0,0,0,0.45);';
const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';
const TEXT_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text2);line-height:1.5;';
const CONTROL_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text);background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:10px 12px;width:100%;';
const CANCEL_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;';
const PRIMARY_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;';
let seq = 0;

export function createMoveResourceDialog({ resource, folders = [], onCancel, onConfirm } = {}) {
  seq += 1;
  const overlay = createElement('div', { attrs: { style: OVERLAY_STYLE } });
  const dialog = createElement('div', { attrs: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1', style: DIALOG_STYLE } });
  const close = () => overlay.remove();
  overlay.addEventListener('click', (event) => { if (event.target === overlay) { close(); onCancel?.(); } });
  dialog.addEventListener('keydown', (event) => { if (event.key === 'Escape') { close(); onCancel?.(); } });

  dialog.appendChild(createElement('h3', { attrs: { style: TITLE_STYLE }, text: 'Move Resource' }));
  dialog.appendChild(createElement('p', { attrs: { style: TEXT_STYLE }, text: `Choose the active folder that should contain “${resource?.title ?? 'this resource'}”. The file itself is not copied or duplicated.` }));

  const select = createElement('select', { attrs: { style: CONTROL_STYLE, id: `move-resource-${seq}` } });
  const activeFolders = folders.filter((folder) => !folder.is_system_folder);
  const byId = new Map(activeFolders.map((folder) => [folder.id, folder]));
  const getPath = (folder) => {
    const names = [];
    const seen = new Set();
    let current = folder;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.unshift(current.name);
      current = byId.get(current.parent_folder_id);
    }
    return names.join(' / ');
  };
  activeFolders
    .slice()
    .sort((a, b) => {
      const left = [a.category_name, a.academic_year_label, a.semester_label, getPath(a)].filter(Boolean).join(' / ');
      const right = [b.category_name, b.academic_year_label, b.semester_label, getPath(b)].filter(Boolean).join(' / ');
      return left.localeCompare(right);
    })
    .forEach((folder) => {
      const label = [folder.category_name, folder.academic_year_label, folder.semester_label, getPath(folder)].filter(Boolean).join(' / ');
      select.appendChild(createElement('option', { attrs: { value: folder.id }, text: label }));
    });
  if (!activeFolders.length) select.appendChild(createElement('option', { attrs: { value: '' }, text: 'No active folders available' }));
  if (resource?.folder_id) select.value = resource.folder_id;
  dialog.appendChild(select);

  const footer = createElement('div', { attrs: { style: 'display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;' } });
  const cancel = createElement('button', { attrs: { type: 'button', style: CANCEL_STYLE }, text: 'Cancel' });
  const confirm = createElement('button', { attrs: { type: 'button', style: PRIMARY_STYLE }, text: 'Move Resource' });
  cancel.addEventListener('click', () => { close(); onCancel?.(); });
  confirm.addEventListener('click', () => {
    if (!select.value) return;
    close();
    onConfirm?.(select.value);
  });
  footer.appendChild(cancel);
  footer.appendChild(confirm);
  dialog.appendChild(footer);
  overlay.appendChild(dialog);
  setTimeout(() => select.focus(), 0);
  return overlay;
}

export default createMoveResourceDialog;
