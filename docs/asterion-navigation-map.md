# ASTERION navigation map

Branch: `feat/asterion-live-arena`

This map records where existing Mini App screens are exposed after the five-category navigation reorganization. It is an inventory of existing screens, not a declaration that unimplemented features exist.

| Existing screen / feature | Primary category | Entry / subsection | Notes |
|---|---|---|---|
| `game` | Грати | Запустити гру | Existing mode-selection and match entry flow retained. |
| `shop` | Магазин | Каталог магазину | Existing product catalogue and purchase actions retained. |
| `boosters` | Магазин | Бустери | Existing booster inventory/activation view retained. |
| `economy` | Магазин | Валюти та пропозиції | Existing gold and Telegram Stars information retained. |
| `inventory` | Ігровий розвиток | Інвентар | Existing owned-item view retained. |
| `quests` | Ігровий розвиток | Завдання | Existing quest and claim actions retained. |
| `rewards` | Ігровий розвиток | Щоденні нагороди | Existing daily reward and claim flow retained. |
| `achievements` | Ігровий розвиток | Досягнення | Existing pilot achievement progression retained. |
| `clans` | Ігровий розвиток | Клани | Existing clan center, member roles, treasury, chat and clan actions retained. |
| `rating` | Ігровий розвиток | Рейтинг і ліги | Existing leaderboard view retained. |
| `profile` | Налаштування | Профіль пілота | Reached from the settings category list; its return action goes back to settings. |
| `settings` | Налаштування | Параметри гри | Opens a category list first; interface/sound, graphics and controls open separately. |
| `dev` | Інше | Imperator | Owner-only entry; visibility and authorization remain role-gated. |
| `gameAdmin` | Інше | Адміністрування | Admin-only entry; visibility and authorization remain role-gated. |
| `tutorialStart` | Інше | Швидке навчання | Existing interactive tutorial action; moved out of the home screen into the Other category. |

## Shell and non-navigation screens

- `home`: home shell, not an additional primary category.
- `loading`: startup-only screen.
- `startupError`: startup recovery screen.
- `game`: the actual game screen, entered through Грати.
- Tutorial, match preparation, elimination and in-game settings remain part of their existing flows and are not duplicated as primary navigation categories.

## Navigation behavior

- Exactly five primary categories: Грати, Магазин, Ігровий розвиток, Налаштування, Інше.
- Each category opens a short list of real subsections; detail screens are not expanded on the category landing view.
- Primary navigation supports horizontal touch swipe. Active category is emphasized; inactive categories remain visible and smaller.
- Profile is reached from Налаштування and returns to that category.
- Clan center is reached from Ігровий розвиток.
- Owner/admin entries remain hidden unless the corresponding authorization state allows them.
- The existing quick tutorial is available under Інше. No placeholder help, support, news or other screens are invented when no such screen exists in the current application.
