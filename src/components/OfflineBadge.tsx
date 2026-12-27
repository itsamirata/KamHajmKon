import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from './Badge.tsx';

export interface OfflineBadgeProps {
  /** Force display (useful for previews and showcases) */
  forceOffline?: boolean;
  label?: string;
}

/**
 * Compact amber offline indicator chip.
 */
export function OfflineBadge({ forceOffline = false, label = 'آفلاین' }: OfflineBadgeProps) {
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (!forceOffline && online) return null;

  return (
    <Badge
      role="status"
      aria-live="polite"
      variant="warning"
      title="حالت آفلاین فعال است"
      icon={<WifiOff className="w-3.5 h-3.5 shrink-0" />}
    >
      {label}
    </Badge>
  );
}
