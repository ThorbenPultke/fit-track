# Fit-Track implementation plan

Status: approved. All milestones are released. The technical design is in [architecture.md](architecture.md).

## 1. Where the requirements needed a challenge

| Requirement                         | Issue                                                   | Plan                                                                                          |
| ----------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Offline web app, local network only | Browsers require trusted HTTPS for offline apps         | The existing nginx reverse proxy provides HTTPS; no open ports                                |
| Sync when back home                 | iOS does not run web apps in the background             | Sync starts when the app is opened; a visible status shows unsynced changes                   |
| Rest timer                          | A locked iPhone suspends web apps, so no reliable alarm | The timer stays accurate and keeps the screen on; lock-screen alerts come with the native app |
| Local data on the phone             | iOS may clear website data                              | Prompt to install to the Home Screen, request persistent storage, sync early                  |
| Recap created on 12 December        | A fixed snapshot would miss up to 20 days of training   | Shown from 12 December to 1 January inclusive, recalculated live                              |
| Update button                       | Needs root-equivalent Docker access                     | Isolated updater with one permitted action, backup and rollback                               |
| No passwords                        | Anyone on the network can see and change every profile  | Accepted for a trusted home network                                                           |
| Empty AI Coach tab                  | Uses one of five navigation slots                       | Included as requested; can be hidden in settings                                              |

## 2. User experience

Retained from RepCount: large titles, grouped rounded cards, a teal accent, the diary with date tiles, set rows with numbered circles, and the plan structure. Name, icon and artwork will be our own.

**Navigation:** Diary, Plans, Statistics, Coach, Profile. A bottom bar on phones and a sidebar on desktop, where the diary and workout appear side by side.

| RepCount today                                     | Fit-Track                                                                               |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Last values appear in grey and are entered per set | **Tap the set circle to confirm the prefilled values.** This also starts the rest timer |
| Rest timer in a separate sheet                     | Compact timer bar on every screen while resting                                         |
| "+" then choose                                    | "+" opens a sheet with plans, last used first, and "Empty workout": two taps to start   |
| Small number fields                                | Large keypad with steps such as ±2.5 kg                                                 |
| Long exercise lists in the diary                   | First few exercises, then "+ 6 more"; tap to open                                       |
| Long notes always expanded                         | Two lines, tap to expand                                                                |
| Statistics and records locked                      | All included                                                                            |
| Delete through menus                               | Menu, with undo                                                                         |

Targets: repeating last time's set takes **one tap**, starting a planned workout **two**. A running workout survives reloads and stays reachable from every tab.

**Statistics:** weekly frequency, duration, volume and sets; estimated 1RM, best set and records per exercise; category balance; body weight. Exercises without weight show time, distance or reps instead of a meaningless volume.

**Recap:** full-screen story with total workouts, time and volume, activity heatmap, favourite exercise, biggest improvement, records, longest streak and a shareable final card.

**Accessibility:** WCAG AA contrast in both themes, 44 px touch targets, keyboard use on desktop, reduced motion respected.

## 3. Milestones

Each milestone ends with something that runs and can be tried.

1. **Foundation.** Monorepo, linting, tests, CI, Compose stack, release pipeline.
   _Done when_ a test release publishes images and the stack starts with one command.
2. **Offline and sync skeleton.** Profiles, app shell in light and dark, local database, sync engine, HTTPS, installable web app.
   _Done when_ an iPhone in flight mode records an entry that appears on the desktop after reconnecting. This is the riskiest part, so it comes first.
3. **Workout tracking.** Exercise and category editor, starter catalogue, live workout, sets, notes, rest timer, finish screen, diary by month, calendar.
   _Done when_ a real gym session can be tracked completely offline.
4. **Training plans.** Create, edit, reorder and duplicate plans; start from a plan; save a workout as a plan; supersets.
   _Done when_ Push, Pull and Ganzkörper can be recreated and used. **From here it can replace RepCount for daily use.**
5. **Updates and backups.** Updater, Update button with release notes, daily backups, tested restore.
   _Done when_ a good release installs and a deliberately broken one rolls back without data loss.
6. **CSV import.** Column mapping, exercise matching, preview before saving, safe to repeat.
   _Done when_ a sample imports with matching totals and a second import creates no duplicates.
7. **Statistics.** Overview, exercise and category pages.
   _Done when_ results match hand-checked examples.
8. **Yearly recap and Coach placeholder.** Includes a preview switch, so testing does not depend on December.
   _Done when_ the recap appears and disappears on the correct dates in the time zone of the device.

9. **AI Coach.** Hints from fixed rules, an MCP server for any AI agent, and suggestions to accept or reject. See [coach.md](coach.md).
   _Done when_ an agent can read the training, and its suggestions are decided in the app.

Later: Capacitor iOS and Android apps. Installing an iOS app permanently on your own phone normally needs a paid Apple Developer account; free signing expires after a few days.

**Testing:** unit tests for domain logic, randomised multi-device tests proving that sync converges, API tests against real PostgreSQL, and browser tests with the network switched off.

## 4. Getting data out of RepCount without Premium

The built-in CSV export is Premium-only ([RepCount help](https://www.repcountapp.com/support/article/70-where-is-the-csv-export)). In recommended order:

1. **Ask RepCount for it; this is free.** Its [privacy policy](https://www.repcountapp.com/privacy) lists the rights to access your personal data and to export your workout data, with feedback@repcountapp.com as contact. GDPR Articles 15 and 20 support the same request in the EU, normally with a reply due within one month.
2. **Read your own iPhone backup.** A local backup may contain RepCount's database. Whether it does, and in what format, is unverified.
3. **Check the app for a free trial, or pay for one month.** I could not confirm that a trial is currently offered.

Apple Health is not a substitute: RepCount's documentation mentions only workouts and body weight, not sets. Bypassing the paywall is not part of this plan.

**Do not delete the RepCount account until the import is verified**; deletion is permanent.

Request to send from the email address registered with RepCount:

> Subject: Request for a copy of my workout data
>
> Hello,
>
> Under Articles 15 and 20 GDPR, and the rights listed in your privacy policy, I request a copy of the personal data linked to my RepCount account. Please include my complete workout history (workouts, exercises, sets, weights, repetitions, times, distances, notes and body weight), my training plans and my custom exercises.
>
> Please send it in a structured, commonly used, machine-readable format such as CSV or JSON. The account is registered to this email address.
>
> Thank you.

RepCount's column format is not documented, so the importer recognises columns by their English or German headings and lets the user correct them. It was tested with the formats of Strong and Hevy, not with a real RepCount file yet.

## 5. Assumptions to correct if wrong

- The interface ships in German and English, following the device language.
- Weights are in kg, and weeks start on Monday. Pounds are not offered yet.
- Each profile has its own exercises and plans.
- The recap window is yours (until 1 January); RepCount itself shows it until 15 January.
- The server is a Linux machine, amd64 or arm64.

## 6. Needed from you

| What                                                                                                    | When                                  |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Send the RepCount request                                                                               | Now, because the reply may take weeks |
| nginx site from `deploy/nginx.conf.example` and a DNS name pointing to the nginx LAN address            | Milestone 2                           |
| Router exception if it blocks public names pointing to local addresses (FRITZ!Box does this by default) | Milestone 2                           |
| A RepCount export file                                                                                  | Milestone 6                           |

The RepCount screenshots are not copied into the repository because they show an email address.
