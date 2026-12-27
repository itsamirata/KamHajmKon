import { useId } from 'react';
import { Button } from './Button.tsx';
import { Modal } from './Modal.tsx';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Centered confirmation / warning alert dialog built on Modal.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'تأیید',
  cancelLabel = 'انصراف',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();

  return (
    <Modal
      open={open}
      onClose={onCancel}
      closeOnEscape
      role="alertdialog"
      ariaLabelledBy={titleId}
      size="sm"
    >
      <div className="relative z-10 p-5 sm:p-6">
        <h3 id={titleId} className="text-base sm:text-lg font-extrabold text-theme-primary">
          {title}
        </h3>
        <p className="text-sm text-theme-secondary leading-7 mt-2">{description}</p>
        <div className="grid grid-cols-2 gap-3 mt-6">
          <Button variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'solid-danger' : 'primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
