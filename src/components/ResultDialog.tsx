import { Trash2, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import { CopyButton } from './CopyButton.tsx';
import { Modal } from './Modal.tsx';

export interface ResultDialogData {
  id: string;
  title: string;
  subtitle?: string;
  headline?: string;
  copyText?: string;
  confirmLabel?: string;
  body?: ReactNode;
  extraAction?: {
    label: string;
    onClick: () => void;
    destructive?: boolean;
    icon?: ReactNode;
  };
}

export interface ResultDialogProps {
  result: ResultDialogData | null;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

/**
 * Unified Liquid Glass result/preview modal.
 * Reusable across OCR results, compressed image summaries, PDF outputs, dictionary entries, etc.
 */
export function ResultDialog({ result, onClose, onNotify }: ResultDialogProps) {
  const titleId = useId();

  return (
    <Modal
      open={Boolean(result)}
      onClose={onClose}
      closeOnEscape
      role="dialog"
      ariaLabelledBy={titleId}
      size="md"
    >
      {result && (
        <div key={result.id} className="flex flex-col max-h-[82dvh] min-h-0">
          <div className="relative z-10 flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b glass-divider shrink-0">
            <div className="min-w-0">
              <h3 id={titleId} className="text-base font-extrabold text-theme-primary truncate">
                {result.title}
              </h3>
              {result.subtitle && (
                <p className="text-xs text-theme-secondary mt-0.5 truncate">{result.subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="min-w-[38px] min-h-[38px] -ml-1 rounded-full inline-flex items-center justify-center text-theme-secondary hover:text-theme-primary hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative z-10 flex-1 overflow-y-auto px-5 py-5">
            {result.headline && (
              <div className="text-center text-2xl sm:text-3xl font-black text-theme-primary break-words leading-snug">
                {result.headline}
              </div>
            )}
            {result.body && <div className={result.headline ? 'mt-4' : ''}>{result.body}</div>}
          </div>

          <div className="relative z-10 px-5 pt-3 pb-4 border-t glass-divider shrink-0 space-y-2.5">
            {result.extraAction && (
              <Button
                variant={result.extraAction.destructive ? 'soft-danger' : 'ghost'}
                size="sm"
                fullWidth
                onClick={result.extraAction.onClick}
                leadingIcon={
                  result.extraAction.icon ??
                  (result.extraAction.destructive ? (
                    <Trash2 className="w-4 h-4 shrink-0" />
                  ) : undefined)
                }
                className={!result.extraAction.destructive ? 'text-theme-accent min-h-[44px]' : 'min-h-[44px]'}
              >
                {result.extraAction.label}
              </Button>
            )}
            <div className="flex items-center gap-2.5">
              <Button
                variant="confirm"
                onClick={onClose}
                className="flex-1 min-w-0 min-h-[50px] text-sm sm:text-base"
              >
                {result.confirmLabel ?? 'فهمیدم'}
              </Button>
              {result.copyText && (
                <CopyButton text={result.copyText} onNotify={onNotify} compact />
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
