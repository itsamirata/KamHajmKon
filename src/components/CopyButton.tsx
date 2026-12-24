import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { copyText } from '../utils/clipboard.ts';
import { cn } from '../utils/cn.ts';

export interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  onNotify?: (message: string) => void;
  compact?: boolean;
  className?: string;
}

/**
 * Copy-to-clipboard ghost button with check-pop confirmation feedback.
 */
export function CopyButton({
  text,
  label = 'کپی',
  copiedLabel = 'کپی شد',
  onNotify,
  compact = false,
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      onNotify?.('متن با موفقیت کپی شد');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify?.('امکان کپی در این مرورگر نبود');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        'btn-ghost rounded-2xl inline-flex items-center justify-center gap-1.5 font-semibold whitespace-nowrap shrink-0 cursor-pointer',
        compact ? 'min-h-[46px] px-4 text-xs sm:text-sm' : 'min-h-[42px] px-4 text-xs sm:text-sm',
        className
      )}
    >
      {copied ? (
        <>
          <Check className="w-4 h-4 text-theme-accent shrink-0 animate-check-pop" />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy className="w-4 h-4 text-theme-accent shrink-0" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
