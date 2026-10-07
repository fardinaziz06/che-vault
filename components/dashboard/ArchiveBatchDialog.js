/**
 * Batch selector used by both individual-resource and whole-semester
 * archive actions. Visual language matches the existing admin dialogs.
 */

import { createElement } from '../../utils/dom.js';

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';
const DIALOG_STYLE = 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;background:var(--surface);border:1px solid var(--border2);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:18px;box-shadow:0 12px 32px rgba(0,0,0,0.45);';
const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';
const TEXT_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text2);line-height:1.5;';
const LABEL_STYLE = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);display:block;margin-bottom:6px;';
const CONTROL_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text);background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:10px 12px;width:100%;';
const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';
const CANCEL_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;';
const PRIMARY_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;';
const DANGER_STYLE = 'background:rgba(248,113,113,0.08);border:1px solid rgba(248,113,113,0.28);color:var(--red);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;';

let seq = 0;

/**
 * @param {{
 *   batches?: object[],
 *   title?: string,
 *   message?: string,
 *   confirmLabel?: string,
 *   onCreateBatch?: (number:number)=>Promise<object|null>,
 *   onConfirm?: (batch:object)=>void,
 *   onCancel?: ()=>void,
 * }} props
 */
export function createArchiveBatchDialog({
  batches = [],
  title = 'Archive Resource',
  message = 'Choose the historical batch that should contain this snapshot. Nothing is deleted from the active Vault.',
  confirmLabel = 'Archive',
  onCreateBatch,
  onConfirm,
  onCancel,
} = {}) {
  seq += 1;
  const overlay = createElement('div', { classNames: ['upload-resource-dialog-overlay'], attrs: { style: OVERLAY_STYLE } });
  const dialog = createElement('div', { attrs: { role: 'dialog', 'aria-modal': 'true', style: DIALOG_STYLE, tabindex: '-1' } });

  const close = () => overlay.remove();
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) { close(); onCancel?.(); }
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); onCancel?.(); }
  });

  dialog.appendChild(createElement('h3', { attrs: { style: TITLE_STYLE }, text: title }));
  dialog.appendChild(createElement('p', { attrs: { style: TEXT_STYLE }, text: message }));

  const selectWrap = createElement('div');
  selectWrap.appendChild(createElement('label', { attrs: { for: `archive-batch-${seq}`, style: LABEL_STYLE }, text: 'Existing Batch' }));
  const select = createElement('select', { attrs: { id: `archive-batch-${seq}`, style: CONTROL_STYLE } });
  batches.forEach((batch) => select.appendChild(createElement('option', { attrs: { value: batch.id }, text: batch.name })));
  if (!batches.length) select.appendChild(createElement('option', { attrs: { value: '' }, text: 'No batches yet' }));
  selectWrap.appendChild(select);
  dialog.appendChild(selectWrap);

  const createWrap = createElement('div', { attrs: { style: 'display:flex;flex-direction:column;gap:6px;padding-top:2px;' } });
  createWrap.appendChild(createElement('label', { attrs: { for: `archive-batch-new-${seq}`, style: LABEL_STYLE }, text: 'Create New Batch' }));
  const row = createElement('div', { attrs: { style: 'display:flex;gap:8px;align-items:center;' } });
  const input = createElement('input', { attrs: { id: `archive-batch-new-${seq}`, type: 'number', min: '1', max: '100', step: '1', placeholder: '25', style: `${CONTROL_STYLE}flex:1;` } });
  const createBtn = createElement('button', { attrs: { type: 'button', style: PRIMARY_STYLE }, text: 'Create' });
  row.appendChild(input);
  row.appendChild(createBtn);
  createWrap.appendChild(row);
  dialog.appendChild(createWrap);

  const footer = createElement('div', { attrs: { style: FOOTER_STYLE } });
  const cancelBtn = createElement('button', { attrs: { type: 'button', style: CANCEL_STYLE }, text: 'Cancel' });
  cancelBtn.addEventListener('click', () => { close(); onCancel?.(); });
  const confirmBtn = createElement('button', { attrs: { type: 'button', style: PRIMARY_STYLE }, text: confirmLabel });

  createBtn.addEventListener('click', async () => {
    const value = Number(input.value);
    if (!Number.isInteger(value) || value < 1 || value > 100) {
      input.focus();
      return;
    }
    createBtn.disabled = true;
    createBtn.textContent = 'Creating…';
    const batch = await onCreateBatch?.(value);
    createBtn.disabled = false;
    createBtn.textContent = 'Create';
    if (batch?.id) {
      const option = createElement('option', { attrs: { value: batch.id }, text: batch.name });
      select.appendChild(option);
      select.value = batch.id;
      input.value = '';
    }
  });

  confirmBtn.addEventListener('click', () => {
    const batch = batches.find((item) => item.id === select.value);
    if (!batch) {
      select.focus();
      return;
    }
    close();
    onConfirm?.(batch);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);
  dialog.appendChild(footer);
  overlay.appendChild(dialog);

  setTimeout(() => (batches.length ? select : input).focus(), 0);
  return overlay;
}

export default createArchiveBatchDialog;
