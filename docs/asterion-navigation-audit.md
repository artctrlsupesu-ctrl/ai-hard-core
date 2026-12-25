# ASTERION navigation audit — production baseline

Branch audited: `feat/asterion-live-arena`
Source: `miniapp/index.html` and `tests/miniapp.test.mjs`

## Current primary navigation

The current production markup has five bottom-navigation buttons, but they are not the requested five categories:
- РОЗВИТОК → development group
- МІСІЇ → missions group
- АРЕНА → direct game screen
- СПІЛЬНОТА → community group
- ПРОФІЛЬ → profile group

The current grouped panel exposes 11 links:
- development: shop, boosters, inventory, economy
- missions: quests, rewards, achievements
- community: clans, rating
- profile: profile, settings

The current screen IDs include:
`home`, `settings`, `inventory`, `shop`, `clans`, `rating`, `boosters`, `quests`, `rewards`, `achievements`, `profile`, `economy`, `gameAdmin`, `dev`, `game`.

## Target mapping

| Existing screen/function | Target category | Target submenu |
|---|---|---|
| game, home, game modes, match preparation | Грати | Запуск / режими |
| shop | Магазин | Категорії товарів |
| boosters | Магазин | Бустери |
| economy | Магазин | Валюти та пропозиції (only existing actions) |
| inventory | Ігровий розвиток | Інвентар |
| quests | Ігровий розвиток | Завдання |
| rewards | Ігровий розвиток | Нагороди |
| achievements | Ігровий розвиток | Досягнення |
| clans | Ігровий розвиток | Клани |
| rating | Ігровий розвиток | Рейтинг і ліги |
| profile | Налаштування | Профіль |
| settings | Налаштування | Мова, звук, графіка, керування, інтерфейс |
| dev / gameAdmin | Інше | Owner/admin-only tools; preserve existing authorization |
| help, rules, news, support | Інше | Only if present and implemented |

## Findings / risks

1. The existing five-item bottom bar is not the requested taxonomy; it has Arena plus four expandable groups.
2. The existing grouped panel exposes 11 direct links, and its current mapping puts Shop under Development and Clans under Community. Both must move.
3. Profile is a separate screen today and must be reached through Settings in the target structure.
4. Existing navigation tests explicitly assert the old group names and old 11-link mapping. They must be rewritten alongside implementation, not bypassed.
5. `updateGlobalNav()` currently hides the navigation unconditionally (`nav.hidden=true`) and then updates active states; investigate the surrounding visibility logic before changing it.
6. `show(id)` is the central screen transition function and triggers data loading for several screens. Preserve these side effects when introducing nested menus.
7. Do not expose `dev` or `gameAdmin` to ordinary players; retain owner/admin checks.
8. This audit is documentation only. No production deployment or Telegram announcement is authorized by this task.
