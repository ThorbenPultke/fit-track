import { movedPosition, supersetLinks } from '@fit-track/domain';
import { change } from '../data/local-store.ts';
import { useI18n } from '../i18n.ts';
import { useSession } from '../session.tsx';
import { Button } from './ui.tsx';

/** Menu entries that move a row in its list, and join it with the row above as a superset. */
export function ArrangeButtons(props: {
  table: 'workoutExercises' | 'planExercises' | 'plans';
  rows: { id: string; fields: { position: number; supersetId?: string | null | undefined } }[];
  index: number;
  supersets?: boolean;
  onDone: () => void;
}) {
  const { table, rows, index, supersets, onDone } = props;
  const { t } = useI18n();
  const { store } = useSession();
  const row = rows[index];
  const above = rows[index - 1];
  const links = supersetLinks(rows, index);
  if (!row) return null;

  const move = (direction: -1 | 1, label: string) => {
    const position = movedPosition(rows, index, direction);
    return (
      <Button
        variant="plain"
        className="w-full rounded-none! text-left"
        disabled={position === null}
        onClick={() => {
          if (position !== null) void store.write([change(table, row.id, { position })]);
          onDone();
        }}
      >
        {label}
      </Button>
    );
  };

  function join() {
    if (!row || !above) return;
    const aboveLinks = supersetLinks(rows, index - 1);
    // An id left over from an earlier superset must not connect other exercises again.
    const current = aboveLinks.previous ? above.fields.supersetId : null;
    const supersetId = current ?? crypto.randomUUID();
    const joined = current ? [row] : [above, row];
    void store.write(
      joined.map(({ id }) => change(table as 'workoutExercises', id, { supersetId })),
    );
    onDone();
  }

  function leave() {
    if (row) void store.write([change(table as 'workoutExercises', row.id, { supersetId: null })]);
    onDone();
  }

  return (
    <>
      {move(-1, t.moveUp)}
      {move(1, t.moveDown)}
      {supersets && above && !links.previous && (
        <Button variant="plain" className="w-full rounded-none! text-left" onClick={join}>
          {t.joinSuperset}
        </Button>
      )}
      {supersets && (links.previous || links.next) && (
        <Button variant="plain" className="w-full rounded-none! text-left" onClick={leave}>
          {t.leaveSuperset}
        </Button>
      )}
    </>
  );
}
