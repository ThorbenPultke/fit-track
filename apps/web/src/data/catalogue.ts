import { trackingOf, type Preset } from '@fit-track/domain';
import { change, type LocalStore } from './local-store.ts';

type Entry = [key: string, preset: Preset, en: string, de: string];

/** Keys must never change: they decide the row ids. */
const catalogue: { key: string; en: string; de: string; exercises: Entry[] }[] = [
  {
    key: 'chest',
    en: 'Chest',
    de: 'Brust',
    exercises: [
      ['bench-press', 'weight_reps', 'Bench press', 'Bankdrücken'],
      ['incline-bench-press', 'weight_reps', 'Incline bench press', 'Schrägbankdrücken'],
      ['dumbbell-bench-press', 'weight_reps', 'Dumbbell bench press', 'Kurzhantel-Bankdrücken'],
      ['chest-press', 'weight_reps', 'Chest press machine', 'Brustpresse'],
      ['chest-fly', 'weight_reps', 'Cable fly', 'Fliegende am Kabel'],
      ['butterfly', 'weight_reps', 'Butterfly machine', 'Butterfly'],
      ['push-up', 'bodyweight_reps', 'Push-up', 'Liegestütze'],
      ['chest-dip', 'bodyweight_plus_reps', 'Dip', 'Dips'],
    ],
  },
  {
    key: 'back',
    en: 'Back',
    de: 'Rücken',
    exercises: [
      ['deadlift', 'weight_reps', 'Deadlift', 'Kreuzheben'],
      ['pull-up', 'bodyweight_plus_reps', 'Pull-up', 'Klimmzüge'],
      ['assisted-pull-up', 'assisted_reps', 'Assisted pull-up', 'Klimmzüge mit Unterstützung'],
      ['lat-pulldown', 'weight_reps', 'Lat pulldown', 'Latzug'],
      ['barbell-row', 'weight_reps', 'Barbell row', 'Langhantelrudern'],
      ['dumbbell-row', 'weight_reps', 'Dumbbell row', 'Kurzhantelrudern'],
      ['cable-row', 'weight_reps', 'Seated cable row', 'Rudern am Kabel'],
      ['t-bar-row', 'weight_reps', 'T-bar row', 'T-Bar-Rudern'],
      ['back-extension', 'bodyweight_plus_reps', 'Back extension', 'Rückenstrecker'],
    ],
  },
  {
    key: 'shoulders',
    en: 'Shoulders',
    de: 'Schultern',
    exercises: [
      ['overhead-press', 'weight_reps', 'Overhead press', 'Schulterdrücken mit Langhantel'],
      [
        'dumbbell-shoulder-press',
        'weight_reps',
        'Dumbbell shoulder press',
        'Schulterdrücken mit Kurzhanteln',
      ],
      ['shoulder-press-machine', 'weight_reps', 'Shoulder press machine', 'Schulterpresse'],
      ['lateral-raise', 'weight_reps', 'Lateral raise', 'Seitheben'],
      ['reverse-fly', 'weight_reps', 'Reverse fly', 'Reverse Fly'],
      ['face-pull', 'weight_reps', 'Face pull', 'Face Pulls'],
      ['shrug', 'weight_reps', 'Shrug', 'Schulterheben'],
    ],
  },
  {
    key: 'arms',
    en: 'Arms',
    de: 'Arme',
    exercises: [
      ['barbell-curl', 'weight_reps', 'Barbell curl', 'Langhantelcurls'],
      ['dumbbell-curl', 'weight_reps', 'Dumbbell curl', 'Kurzhantelcurls'],
      ['hammer-curl', 'weight_reps', 'Hammer curl', 'Hammercurls'],
      ['cable-curl', 'weight_reps', 'Cable curl', 'Bizepscurls am Kabel'],
      ['triceps-pushdown', 'weight_reps', 'Triceps pushdown', 'Trizepsdrücken am Kabel'],
      ['skull-crusher', 'weight_reps', 'Skull crusher', 'French Press'],
      [
        'overhead-triceps',
        'weight_reps',
        'Overhead triceps extension',
        'Trizepsstrecken über Kopf',
      ],
    ],
  },
  {
    key: 'legs',
    en: 'Legs',
    de: 'Beine',
    exercises: [
      ['squat', 'weight_reps', 'Squat', 'Kniebeugen'],
      ['front-squat', 'weight_reps', 'Front squat', 'Frontkniebeugen'],
      ['leg-press', 'weight_reps', 'Leg press', 'Beinpresse'],
      ['romanian-deadlift', 'weight_reps', 'Romanian deadlift', 'Rumänisches Kreuzheben'],
      ['bulgarian-split-squat', 'weight_reps', 'Bulgarian split squat', 'Bulgarische Kniebeugen'],
      ['lunge', 'weight_reps', 'Lunge', 'Ausfallschritte'],
      ['leg-extension', 'weight_reps', 'Leg extension', 'Beinstrecker'],
      ['leg-curl', 'weight_reps', 'Leg curl', 'Beinbeuger'],
      ['hip-thrust', 'weight_reps', 'Hip thrust', 'Hip Thrusts'],
      ['calf-raise', 'weight_reps', 'Calf raise', 'Wadenheben'],
      ['hip-adduction', 'weight_reps', 'Hip adduction', 'Adduktoren'],
      ['hip-abduction', 'weight_reps', 'Hip abduction', 'Abduktoren'],
    ],
  },
  {
    key: 'core',
    en: 'Core',
    de: 'Bauch',
    exercises: [
      ['plank', 'hold', 'Plank', 'Unterarmstütz'],
      ['side-plank', 'hold', 'Side plank', 'Seitstütz'],
      ['crunch', 'bodyweight_reps', 'Crunch', 'Crunches'],
      ['cable-crunch', 'weight_reps', 'Cable crunch', 'Crunches am Kabel'],
      ['hanging-leg-raise', 'bodyweight_reps', 'Hanging leg raise', 'Beinheben im Hang'],
      ['russian-twist', 'weight_reps', 'Russian twist', 'Russian Twist'],
    ],
  },
  {
    key: 'full-body',
    en: 'Full body',
    de: 'Ganzkörper',
    exercises: [
      ['kettlebell-swing', 'weight_reps', 'Kettlebell swing', 'Kettlebell Swings'],
      ['burpee', 'bodyweight_reps', 'Burpee', 'Burpees'],
      ['farmers-walk', 'weight_hold', "Farmer's walk", 'Farmers Walk'],
    ],
  },
  {
    key: 'cardio',
    en: 'Cardio',
    de: 'Cardio',
    exercises: [
      ['running', 'cardio', 'Running', 'Laufen'],
      ['treadmill', 'cardio', 'Treadmill', 'Laufband'],
      ['cycling', 'cardio', 'Cycling', 'Radfahren'],
      ['rowing-machine', 'cardio', 'Rowing machine', 'Rudergerät'],
      ['cross-trainer', 'cardio', 'Cross trainer', 'Crosstrainer'],
      ['stair-climber', 'cardio', 'Stair climber', 'Stairmaster'],
    ],
  },
  {
    key: 'mobility',
    en: 'Stretching',
    de: 'Dehnen',
    exercises: [
      ['hamstring-stretch', 'hold', 'Hamstring stretch', 'Beinrückseite dehnen'],
      ['hip-flexor-stretch', 'hold', 'Hip flexor stretch', 'Hüftbeuger dehnen'],
      ['chest-stretch', 'hold', 'Chest stretch', 'Brust dehnen'],
    ],
  },
  { key: 'stability', en: 'Stability', de: 'Stabilität', exercises: [] },
];

/** The languages differ in the counter, so two devices with different languages still agree. */
const clocks = { en: '000000000000000-0000-00000000', de: '000000000000000-0001-00000000' };

/** Categories that came later, so profiles from before do not have them yet. */
const addedLater = ['stability'];

async function addLaterCategories(store: LocalStore, profileId: string, language: 'de' | 'en') {
  for (const category of catalogue.filter(({ key }) => addedLater.includes(key))) {
    const id = await derivedId(profileId, `category/${category.key}`);
    // Deleted rows are still stored, so a category somebody deleted does not come back.
    if (await store.db.categories.get(id)) continue;
    const names = [category.en, category.de].map((name) => name.toLowerCase());
    const own = await store.db.categories
      .filter(
        ({ fields }) =>
          fields.deletedAt === null && names.includes(fields.name.trim().toLowerCase()),
      )
      .count();
    if (own > 0) continue;
    await store.addMissing(
      [change('categories', id, { name: category[language], deletedAt: null })],
      clocks[language],
    );
  }
}

/** Adds the starter exercises if the profile never had any. */
export async function seedCatalogue(store: LocalStore, profileId: string, language: 'de' | 'en') {
  if ((await store.db.exercises.count()) > 0) {
    await addLaterCategories(store, profileId, language);
    return;
  }
  // The ids are worked out first, because a database transaction cannot wait for the hashes.
  const groups = await Promise.all(
    catalogue.map(async (category) => {
      const categoryId = await derivedId(profileId, `category/${category.key}`);
      const exercises = category.exercises.map(async ([key, preset, en, de]) =>
        change('exercises', await derivedId(profileId, `exercise/${key}`), {
          name: language === 'de' ? de : en,
          categoryId,
          ...trackingOf(preset),
          note: '',
          restSeconds: null,
          deletedAt: null,
        }),
      );
      return [
        change('categories', categoryId, { name: category[language], deletedAt: null }),
        ...(await Promise.all(exercises)),
      ];
    }),
  );
  await store.seed(groups.flat(), clocks[language]);
}

/** Ids of the starter rows under their names in both languages, for matching imported names. */
export async function catalogueNames(profileId: string, normalize: (name: string) => string) {
  const names = { categories: new Map<string, string>(), exercises: new Map<string, string>() };
  for (const category of catalogue) {
    const categoryId = await derivedId(profileId, `category/${category.key}`);
    for (const name of [category.en, category.de]) {
      names.categories.set(normalize(name), categoryId);
    }
    for (const [key, , en, de] of category.exercises) {
      const id = await derivedId(profileId, `exercise/${key}`);
      for (const name of [en, de]) names.exercises.set(normalize(name), id);
    }
  }
  return names;
}

/** The same id on every device, so that starter rows created twice are the same rows. */
export async function derivedId(profileId: string, key: string): Promise<string> {
  const input = new TextEncoder().encode(`${profileId}/${key}`);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', input)).slice(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x80;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
