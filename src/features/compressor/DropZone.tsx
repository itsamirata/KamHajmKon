import { ImagePlus, Sparkles } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { Button, GlassCard, IconBadge } from '../../index.ts';
import { cn } from '../../utils/cn.ts';

export interface DropZoneProps {
  onFilesSelected: (files: FileList | File[]) => void;
  verifiedFirstName?: string;
}

export function DropZone({ onFilesSelected, verifiedFirstName }: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const openPicker = () => inputRef.current?.click();

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-3 animate-view-enter">
      {verifiedFirstName && (
        <GlassCard
          surface="accent-stage"
          padding="sm"
          radius="2xl"
          className="flex items-center gap-3 px-4 py-3"
        >
          <span className="accent-soft-badge w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0">
            <Sparkles className="w-4.5 h-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-black text-theme-primary leading-snug truncate">
              سلام <span className="text-theme-accent">{verifiedFirstName}</span> عزیز!
            </p>
            <p className="text-xs text-theme-secondary leading-5 mt-0.5">
              آماده‌اید تصاویرتان را سریع و باکیفیت کم‌حجم کنید؟
            </p>
          </div>
        </GlassCard>
      )}

      <GlassCard
        padding="md"
        className={cn(
          'relative border-dashed border-[1.5px] text-center transition-all duration-200 cursor-pointer',
          dragging ? 'unither-dropzone-active scale-[1.01]' : 'glass-panel-interactive'
        )}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={openPicker}
        role="button"
        tabIndex={0}
        aria-label="انتخاب یا رها کردن تصاویر"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openPicker();
          }
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif"
          multiple
          className="sr-only"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onFilesSelected(e.target.files);
              e.target.value = '';
            }
          }}
        />

        <div className="flex flex-col items-center py-6 sm:py-9">
          <IconBadge size="md" variant={0} className="mb-4">
            <ImagePlus className="w-6 h-6" />
          </IconBadge>

          <h1 className="text-lg sm:text-xl font-black text-theme-primary">
            تصویر خود را انتخاب کنید
          </h1>
          <p className="text-xs sm:text-sm text-theme-secondary leading-6 mt-1.5 max-w-xs">
            پشتیبانی از JPEG، PNG و WebP — پردازش فقط در دستگاه شما.
          </p>

          <Button
            variant="primary"
            size="md"
            className="mt-5 px-8"
            leadingIcon={<ImagePlus className="w-4 h-4" />}
            onClick={(e) => {
              e.stopPropagation();
              openPicker();
            }}
          >
            انتخاب تصویر
          </Button>
        </div>
      </GlassCard>
    </div>
  );
}
