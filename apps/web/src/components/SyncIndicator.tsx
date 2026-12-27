import { Link } from '@tanstack/react-router';
import { useSyncText } from '../features/profile/use-sync-text.ts';

/** One line that says whether anything still has to reach the server. */
export function SyncIndicator() {
  const { text, tone } = useSyncText();
  const color = { good: 'bg-accent', waiting: 'bg-warning', bad: 'bg-danger' }[tone];
  return (
    <Link to="/profile" className="flex items-center gap-2 text-sm text-muted">
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${color}`} />
      <span role="status">{text}</span>
    </Link>
  );
}
