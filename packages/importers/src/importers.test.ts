import { describe, expect, it } from 'vitest';
import { detectColumns, detectOptions } from './columns.ts';
import { convert } from './convert.ts';
import { parseCsv } from './csv.ts';
import { detectDateOrder, parseDate, parseDuration, parseNumber } from './values.ts';

function read(text: string) {
  const table = parseCsv(text);
  const mapping = detectColumns(table);
  return { mapping, ...convert(table, mapping, detectOptions(table, mapping, 'dmy')) };
}

const local = (...parts: [number, number, number, number?, number?, number?]) =>
  new Date(...(parts as [number, number, number])).toISOString();

describe('CSV', () => {
  it('reads quotes, line breaks in fields and line numbers', () => {
    const table = parseCsv('\uFEFFa;"b;c"\r\n1;"say ""hi""\nthere"\r\n\r\n2;x');
    expect(table).toEqual({
      header: ['a', 'b;c'],
      rows: [
        { line: 2, cells: ['1', 'say "hi"\nthere'] },
        { line: 5, cells: ['2', 'x'] },
      ],
    });
  });

  it('follows the delimiter hint of Excel', () => {
    expect(parseCsv('sep=;\na,b;c\n1;2').header).toEqual(['a,b', 'c']);
  });
});

describe('values', () => {
  it.each([
    ['2026-03-04 18:05:06', local(2026, 2, 4, 18, 5, 6)],
    ['2026-03-04T18:05:06Z', '2026-03-04T18:05:06.000Z'],
    ['04.03.2026, 18:05', local(2026, 2, 4, 18, 5)],
    ['4/3/26 6:05 PM', local(2026, 2, 4, 18, 5)],
    ['4 Mar 2026, 18:05', local(2026, 2, 4, 18, 5)],
    ['Mittwoch, 4. März 2026 um 18:05', local(2026, 2, 4, 18, 5)],
    ['March 4, 2026 at 12:05\u202fAM', local(2026, 2, 4, 0, 5)],
    ['04.03.2026', local(2026, 2, 4, 12)],
  ])('reads the date %s', (text, expected) => {
    expect(parseDate(text, 'dmy')?.date.toISOString()).toBe(expected);
  });

  it.each(['', 'soon', '31.02.2026', '2026-13-01'])('refuses the date "%s"', (text) => {
    expect(parseDate(text, 'dmy')).toBeNull();
  });

  it('finds the order of day and month, or says that it is unclear', () => {
    expect(detectDateOrder(['01/02/2026', '12/27/2026'])).toBe('mdy');
    expect(detectDateOrder(['01/02/2026', '27/12/2026'])).toBe('dmy');
    expect(detectDateOrder(['01/02/2026'])).toBeNull();
    expect(detectDateOrder(['2026-01-02'])).toBe('not_needed');
  });

  it('reads numbers and durations as people write them', () => {
    expect(['62,5', '62.5', '1.234,5', '60 kg', '-20', 'x'].map(parseNumber)).toEqual([
      62.5,
      62.5,
      1234.5,
      60,
      -20,
      undefined,
    ]);
    expect(
      ['90', '1:30', '1:05:00', '1h 5m', '45 min', '-'].map((text) => parseDuration(text)),
    ).toEqual([90, 90, 3900, 3900, 2700, undefined]);
  });
});

describe('exports', () => {
  it('reads an export with one row per set, like Strong', () => {
    const { workouts, exercises, problems } =
      read(`Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes
2026-01-05 18:00:00,"Push",1h 10m,"Bench Press (Barbell)",W,40.0,10,0,0,"",""
2026-01-05 18:00:00,"Push",1h 10m,"Bench Press (Barbell)",1,80.0,8,0,0,"felt good",""
2026-01-05 18:00:00,"Push",1h 10m,"Bench Press (Barbell)",Rest Timer,0,0,0,120,"",""
2026-01-05 18:00:00,"Push",1h 10m,"Push Up",1,0,20,0,0,"",""
2026-01-02 18:00:00,"Run",30m,"Running",1,0,0,5.2,1800,"",""`);
    expect(problems).toEqual([]);
    expect(workouts.map(({ name }) => name)).toEqual(['Run', 'Push']);
    expect(workouts[1]).toMatchObject({
      startedAt: local(2026, 0, 5, 18),
      endedAt: local(2026, 0, 5, 19, 10),
    });
    expect(exercises.map(({ metrics }) => metrics)).toEqual([
      ['weight', 'reps'],
      ['reps'],
      ['duration', 'distance'],
    ]);
    expect(workouts[0]?.entries[0]?.sets[0]).toMatchObject({ distance: 5200, duration: 1800 });
    expect(workouts[1]?.entries[0]?.sets).toHaveLength(2);
    expect(workouts[1]?.entries[1]?.sets[0]).toMatchObject({ weight: null, reps: 20 });
  });

  it('reads pounds, miles and set types, like Hevy', () => {
    const { mapping, workouts } =
      read(`"title","start_time","end_time","description","exercise_title","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds"
"Legs","28 Mar 2026, 17:29","28 Mar 2026, 18:14","","Squat","",0,"warmup",135,5,,
"Legs","28 Mar 2026, 17:29","28 Mar 2026, 18:14","","Squat","",1,"normal",225,5,,`);
    expect(mapping).toMatchObject({ workoutName: 0, date: 1, end: 2, kind: 7, weight: 8 });
    expect(workouts).toHaveLength(1);
    expect(workouts[0]?.endedAt).toBe(local(2026, 2, 28, 18, 14));
    expect(workouts[0]?.entries[0]?.sets).toMatchObject([
      { kind: 'warmup', weight: 61235, reps: 5 },
      { kind: 'working', weight: 102058, reps: 5 },
    ]);
  });

  it('reads body weight that RepCount wrote as weight', () => {
    const file = `Workout Start;Workout End;Exercise;Weight;Reps;Notes;Kcal;Distance;Duration;Category;Name;Bodyweight;Set type
2026-03-09 18:00;2026-03-09 19:00;"Pull-up";-76;8;"";;;;"Back";"Pull";;"normal"
2026-03-09 18:00;2026-03-09 19:00;"Band pull-up";-20;8;"";;;;"Back";"Pull";;"normal"
2026-03-02 18:00;2026-03-02 19:00;"Dips";0;9;"";;;;"Triceps";"Push";;"normal"
2026-03-02 18:00;2026-03-02 19:00;"Bench";75;5;"";;;;"Chest";"Push";;"normal"
2026-03-02 18:00;2026-03-02 19:00;"Bench";60;8;"";;;;"Chest";"Push";;"normal"
2026-03-01 18:00;2026-03-01 19:00;"Dips";75;4;"";;;;"Triceps";"Push";75;"normal"
2026-03-01 18:00;2026-03-01 19:00;"Running";;;"";;0.5;360;"Cardio";"Push";75;"normal"`;
    const { mapping, workouts, exercises, bodyWeightSets } = read(file);
    expect(mapping).toMatchObject({ exercise: 2, workoutName: 10, duration: 8, bodyWeight: 11 });
    expect(bodyWeightSets).toBe(2);
    expect(workouts).toMatchObject([
      {
        name: 'Push',
        bodyWeight: 75_000,
        entries: [
          { exercise: 'Dips', sets: [{ weight: null, reps: 4 }] },
          { exercise: 'Running', sets: [{ distance: 500, duration: 360 }] },
        ],
      },
      // The body weight stays until the next one.
      {
        bodyWeight: 75_000,
        entries: [{ sets: [{ weight: null }] }, { sets: [{ weight: 75_000 }, { weight: 60_000 }] }],
      },
      { name: 'Pull', bodyWeight: 76_000, entries: [{ sets: [{ weight: null }] }, {}] },
    ]);
    const assisted = (all: typeof exercises) =>
      all.filter((exercise) => exercise.assisted).map(({ name }) => name);
    expect(assisted(exercises)).toEqual(['Band pull-up']);

    const table = parseCsv(file);
    const options = { ...detectOptions(table, mapping, 'dmy'), keepBodyWeight: true };
    const literal = convert(table, mapping, options);
    expect(literal.workouts[0]?.entries[0]?.sets[0]?.weight).toBe(75_000);
    expect(assisted(literal.exercises)).toEqual(['Pull-up', 'Band pull-up']);
  });

  it('reads a German file and reports rows it leaves out', () => {
    const { workouts, exercises, problems } =
      read(`Datum;Uhrzeit;Training;Übung;Kategorie;Gewicht (kg);Wdh.;Notiz
27.12.2026;18:30;Pull;Latzug;Rücken;62,5;10;
27.12.2026;18:30;Pull;Klimmzüge;Rücken;-20;8;mit Band
27.12.2026;18:30;Pull;Latzug;Rücken;viel;10;
irgendwann;18:30;Pull;Latzug;Rücken;60;10;
27.12.2026;18:30;Pull;;Rücken;60;10;
27.12.2026;18:30;Pull;Latzug;Rücken;;;`);
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({
      name: 'Pull',
      startedAt: local(2026, 11, 27, 18, 30),
      entries: [
        { exercise: 'Latzug', sets: [{ weight: 62_500, reps: 10 }] },
        { exercise: 'Klimmzüge', sets: [{ weight: 20_000, note: 'mit Band' }] },
      ],
    });
    expect(exercises[1]).toMatchObject({ category: 'Rücken', assisted: true });
    expect(problems).toEqual([
      { line: 4, reason: 'value' },
      { line: 5, reason: 'date' },
      { line: 6, reason: 'exercise' },
      { line: 7, reason: 'empty' },
    ]);
  });
});
