import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel?: string;
  checkboxLabel?: string;
  defaultChecked?: boolean;
  onConfirm: (checked: boolean) => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  title,
  message,
  confirmLabel = 'Delete',
  checkboxLabel,
  defaultChecked = true,
  onConfirm,
  onCancel,
}) => {
  const [checked, setChecked] = useState(defaultChecked);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      onClick={onCancel}
    >
      <div
        className="animate-sheet-up w-full max-w-sm rounded-3xl border border-white/[0.1] bg-[#131A26] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full p-1 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-300">{message}</p>

        {checkboxLabel && (
          <label className="mt-3 flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#0B0F17]/70 px-3 py-2.5 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            <span>{checkboxLabel}</span>
          </label>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-white/[0.1] bg-[#0B0F17] py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.06]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(checked)}
            className="rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white hover:bg-rose-400"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
