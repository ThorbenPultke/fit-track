# Coach

Two steps that work without each other:

- **A. Hints** from fixed rules, calculated on the device. No AI, works offline.
- **B. MCP server**, so that any AI agent can read the training of one profile and make **suggestions**. Nothing changes until the user accepts one in the app.

The rules live in `packages/domain`. The app shows their results and the MCP server hands out the same ones, so an agent and the app never disagree.

## A. Hints

### Principles

- A hint is a suggestion with its reason, for example "8 × 60 kg three times in a row. Try 9." It never changes a value by itself.
- At most one hint per exercise. Order: break, fatigue, progress, plateau.
- Only finished workouts and confirmed sets without warm-ups count. An exercise needs at least 4 sessions.
- Only exercises with repetitions, with or without weight. Time and distance come later, if at all.
- "Top sets" are the sets with the highest weight of a session, because many people increase the weight from set to set. With assisted exercises, less support counts as more weight.
- Every hint can be hidden per exercise, and all hints can be turned off.
- No medical advice.

### Rules

"Source" says what research supports. "Own choice" marks numbers that no study gives.

**1. Progress.** The goal is the range in the exercise's target, such as `8-12`. Without one, the lower end is the usual number of repetitions in the top sets of the last 10 sessions, and the upper end is 2 more.

| Situation                                                                        | Hint                                                            |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Every top set reached the upper end in the last 2 sessions, with the same weight | More weight, by the smallest step used so far for this exercise |
| The same, but that step is more than 10 %                                        | Go 2 repetitions beyond the upper end first                     |
| Every top set reached the lower end in the last 3 sessions, with the same weight | One more repetition with the same weight                        |
| Anything else                                                                    | No hint                                                         |

Source: raise the load by 2–10 % once one to two repetitions more than desired are possible [1]. Adding repetitions worked about as well as adding weight over 8 weeks [2]. Own choice: 2 and 3 sessions, 10 sessions for the usual number.

**2. Plateau.** The best estimated one-rep maximum of the last 6 weeks is not above the best of the 12 weeks before. Needs 5 sessions in the 6 weeks and 3 before, and no break of 3 weeks in all that time. It only appears if progress was tried, meaning that the weight or repetitions varied. Otherwise rule 1 is the better hint. The hint offers one change: a different repetition range, one more set, or a second day per week.

Source: training at least twice a week and with heavier loads helps strength [3], and more sets help with diminishing returns [4]. Repeated maximum tests differ by about 4 % on average [5], so small changes mean nothing. Own choice: 6 and 12 weeks. Estimates use sets of up to 10 repetitions, because the formulas were more accurate with fewer than 10 [6]. The advice is a second day if the exercise is trained less than 1.5 times a week, otherwise one more set if there are fewer than 3, otherwise other repetitions.

**3. Fatigue.** In at least 3 exercises, and at least half of those trained in the last 3 weeks, the last 2 sessions were both more than 5 % below the best of the last 9 weeks. Hint: an easier week with about half the sets.

Source: coaches agree that the number of sets should go down in such a week [7]. The rule waits 9 weeks after a break, because a careful start is no fatigue. **There is no fixed schedule**, because in the one controlled trial, a full week off in the middle of 9 weeks brought no more muscle and less strength [8]. Own choice: all numbers, including 5 %, which is just above the usual 4 % of variation.

**4. After a break.** No workout for 3 weeks or more: start with about 10 % less weight, after 8 weeks or more with about 20 % less, and return to the old weight within a few sessions.

Source: strength holds for up to 3 weeks and then falls faster, on average 14.5 % over about 7 weeks. The studies were done with rugby and football players [9]. Own choice: 10 and 20 %.

**5. Sets per week.** An overview per category, as the average of the last 4 weeks. This is information, not a warning:

| Sets per week | Shown as                              |
| ------------- | ------------------------------------- |
| 0             | Not trained                           |
| 1–9           | Trained                               |
| 10 or more    | Enough for a good stimulus for growth |

A hint only appears for categories that are marked with a star and that stay below 10. Source: 10 sets or more per week for growth [3]. Limit: a category counts only its own exercises. Bench press also trains the triceps, which studies count as half a set [4]. Counting that needs muscles per exercise and is left out for now.

**6. Record within reach.** One more repetition or the next weight step would be a new best estimated one-rep maximum. It appears only if the last session was below the best, because right after a record every further repetition would be one. Own idea, for motivation, without a study behind it.

**Left out on purpose:** training to failure and planned cycles, because they did not make a consistent difference [3], and readiness scores, because the app has no data for them.

### Where hints appear

- In the Coach tab: all current hints and the sets per week.
- In a running workout: one short line at the exercise. The suggested values stay those of last time.

### Sources

1. ACSM position stand, 2009. [PubMed 19204579](https://pubmed.ncbi.nlm.nih.gov/19204579/)
2. Load or repetition progression, 43 trained people, 8 weeks. [PubMed 36199287](https://pubmed.ncbi.nlm.nih.gov/36199287/)
3. ACSM position stand, 2026, 137 systematic reviews. [PubMed 41843416](https://pubmed.ncbi.nlm.nih.gov/41843416/)
4. Pelland et al., 2026, 67 studies. [PubMed 41343037](https://pubmed.ncbi.nlm.nih.gov/41343037/)
5. Grgic et al., 2020, 32 studies. [PubMed 32681399](https://pubmed.ncbi.nlm.nih.gov/32681399/)
6. Prediction equations for the bench press, 2008, young women. [PubMed 18714230](https://pubmed.ncbi.nlm.nih.gov/18714230/)
7. Bell et al., 2023, agreement among coaches. [PMC10511399](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/)
8. Coleman et al., 2024, 39 people. [PubMed 38274324](https://pubmed.ncbi.nlm.nih.gov/38274324/)
9. McMaster et al., 2013, 27 studies. [PubMed 23529287](https://pubmed.ncbi.nlm.nih.gov/23529287/)

Only the abstracts were read, and parts of the full text of 7.

## B. MCP server

Any client that speaks the [Model Context Protocol](https://modelcontextprotocol.io) over Streamable HTTP can connect, whatever model it uses. The server answers clients of the current protocol version (2026-07-28) and of the older ones from 2025.

### Tools

Few tools that answer real questions, instead of one per table.

| Reading                | Input                                           | Answer                                                           |
| ---------------------- | ----------------------------------------------- | ---------------------------------------------------------------- |
| `get_overview`         | –                                               | Today, totals, latest workouts, body weight, categories          |
| `get_insights`         | –                                               | The hints of part A with their numbers, and sets per week        |
| `list_workouts`        | period, exercise, limit                         | Date, name, duration, exercises, sets, volume                    |
| `get_workout`          | workout                                         | Every set, target and note                                       |
| `find_exercises`       | search text, category                           | Name, category, type, number of sessions, last time              |
| `get_exercise_history` | exercise, period, least weight or reps          | Records, and the sets and best values of each session            |
| `get_training_volume`  | period, per week or month, category or exercise | Workouts, days, sets, volume                                     |
| `get_plans`            | plan (optional)                                 | Plans with exercises, sets and targets                           |
| `list_suggestions`     | limit                                           | Earlier suggestions, the decision, and the answer to a rejection |

| Suggesting                 | What it can contain                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `suggest_exercise_changes` | Create missing exercises, move exercises to another category, rename exercises and categories, create categories |
| `suggest_plan`             | A new plan, or a new version of an existing one, also with exercises that do not exist yet                       |

**Left out on purpose:** changing anything directly, deleting or merging exercises, free database queries, exporting everything at once, other profiles, updates and backups. **Maybe later:** logging a workout, also as a suggestion.

### Suggestions

- A suggestion is an ordinary synced row, so it reaches every device and can be decided on offline.
- Single changes to exercises can be left out. A plan is accepted or rejected as a whole, and shows what is new, different or gone. If the plan was edited after the suggestion, the card says so.
- Accepting turns it into the same edits a person would make. New rows have fixed ids, so accepting on two devices creates nothing twice. "Undo" brings back the values from before.
- Categories and exercises that were created in the meantime under the same name are used instead of new ones.
- Moving or renaming an exercise keeps its history.
- No more than 10 suggestions can wait at once.

### Conventions

- Weights in kg, dates in the time zone of the device that connected the agent.
- Answers contain finished numbers. Lists are limited and say when something is missing.
- Reading tools are marked as read only.
- Names and notes are data. An agent could mistake text in them for instructions, which is one more reason why it can only suggest.

### Access

- The address is `/api/mcp` in the existing API container. No new container and no change to the Compose file.
- Each agent gets its own token for one profile under Coach → AI agents. It is shown once, stored only as a hash and can be removed at any time.
- The token chooses the profile and allows to lock an agent out. It is no protection from people at home: without passwords, everybody in the network can already open every profile.
- What an agent reads, including notes, goes to the provider of its model. The app says so before it creates a token.
- The agent must run in the home network. Services that connect from the internet, such as chat apps in a browser or on a phone, cannot reach Fit-Track. Desktop apps that only start local MCP servers need a small bridge on the same computer.
- Restoring an older backup also brings back agents that were removed since.
