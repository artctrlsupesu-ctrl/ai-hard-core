# IMPERATOR + VOID — технічний аудит стану на 2026-12-20

## Межі перевірки

Це інвентаризація фактичного коду в активних гілках репозиторію `artctrlsupesu-ctrl/ai-hard-core`, а не твердження про повне функціональне тестування Production. Перевірено структуру Git, основні файли Worker, Durable Object, Mini App, наявні тести та конфігурацію Wrangler. Живі D1-дані, секрети Cloudflare, реальну поведінку на фізичних пристроях і навантажувальні характеристики цим аудитом не підтверджено.

## 1. Поточна топологія репозиторію

| Призначення | Гілка | Основні файли |
|---|---|---|
| Активний Worker / Imperator / API | `feat/imperator-ai-worker-team` | `index.js`, `game-room.js`, `wrangler.jsonc`, `tests/worker.test.mjs` |
| Активний Pages Mini App | `feat/void-space-miniapp` | `miniapp/index.html`, `index.js`, `tests/miniapp.test.mjs` |
| Git default branch | `main` | скорочений окремий `index.js` та workflows |

На момент перевірки:
- Worker-гілка містить `index.js` приблизно 138 KB, `game-room.js` приблизно 18.5 KB і великий набір Worker-тестів.
- Pages-гілка містить власну копію Worker `index.js` приблизно 57 KB, Mini App приблизно 56 KB та окремі тести.
- `main` має інший і значно менший склад файлів (приблизно 27 KB для `index.js`), отже його не можна автоматично вважати повним джерелом поточного Production-коду.
- Wrangler конфігурація активного Worker визначає Workers AI binding `Imperator`, D1 binding `Allcore_Baza_dannih` і Durable Object `GAME_ROOMS` класу `GameRoom`.

**Архітектурний ризик P0/P1:** одна система представлена кількома гілками з різними копіями Worker-коду та різними workflows. Потрібно задокументувати deployment source of truth і ввести контроль сумісності контрактів між Pages та Worker. Не зливати ці гілки механічно: спочатку порівняти історію, конфігурації, схеми й відмінності.

## 2. Карта залежностей

```text
Telegram Mini App (miniapp/index.html)
  ├─ Telegram WebApp SDK / initData
  ├─ HTTPS API → Cloudflare Worker
  │    ├─ /telegram/chat → Imperator tool loop
  │    │    ├─ Workers AI binding: Imperator
  │    │    ├─ D1: agents, tasks, memory, approvals, logs
  │    │    └─ GitHub API via GITHUB_TOKEN
  │    ├─ /game/* → game identity, profile, economy, leaderboard
  │    │    ├─ Telegram initData validation
  │    │    ├─ D1: VoidPlayerProfiles, VoidInventory, VoidPlayerBoosters
  │    │    └─ signed short-lived room ticket (CORE_ACCESS_KEY)
  │    └─ /game/room-connect → Durable Object namespace GAME_ROOMS
  │         └─ GameRoom
  │              ├─ WebSocket attachments (connected players)
  │              ├─ Durable Object storage (pellets, bots, round state)
  │              └─ D1 player reward/profile updates
  └─ Browser-local state: guest device key, HUD layout, UI preferences

GitHub
  ├─ Worker validation workflow
  ├─ Mini App validation workflow
  ├─ Cloudflare Pages build/preview/deploy
  └─ Cloudflare Workers build/deploy
```

## 3. IMPERATOR — підтверджені знахідки

### AI routing / failover

- Основна модель задана константою `MODEL = "@cf/zai-org/glm-4.7-flash"` у Worker `index.js`.
- AI-виклики йдуть через один binding `env.Imperator.run(...)`.
- `resolveWorkersAIModel` нормалізує лише ідентифікатори формату Workers AI `@cf/...`.
- Команда Architect, Programmer, Backend, Frontend, QA та Security створюється як шість ролей, але всі агенти за замовчуванням отримують ту саму модель `MODEL`.
- Виявлений код не містить реєстру незалежних провайдерів, перевірки квот/доступності кількох API, стану активного заступника або автоматичного повернення до основної моделі.

**Висновок:** поточна команда агентів — це рольове делегування в межах одного Workers AI-провайдера, а не failover між незалежними моделями. Для справжнього заступника потрібен provider adapter, конфігурація доступних провайдерів, секрети API, політика лімітів, circuit breaker, idempotency та persisted handoff state.

### Контекст і виконання

- Є D1 таблиці `CoreLogs`, `CoreTasks`, `CoreMemory`, `CoreAgentMemory`, `CoreAgentMessages`, `CoreApprovals`, `CoreSettings`, `Agents` та інші таблиці ядра.
- Імператорський цикл має обмеження `maxRounds = 6`; це захист від нескінченного tool-loop, але не повноцінний міжпровайдерний retry/failover.
- `runTask` атомарно переводить задачу в `running` перед виконанням; повторний паралельний запуск відхиляється. Потрібно окремо перевірити відновлення задач, що залишилися в `running` після аварійного завершення Worker.
- Спеціалісти в команді позначені як аналітичні/read-only; зовнішній запис виконується через обмежені інструменти Імператора та approval-механізм.

## 4. VOID — підтверджені знахідки

### Наявне ігрове ядро

- `GameRoom` — Durable Object для WebSocket-кімнат.
- Поточні константи: 32 гравці, світ 2600×1800, 260 звичайних кульок, раунд 5 хвилин.
- Сервер обробляє повідомлення `move`, `eject`, `admin_bots`; позиції, маса й винагороди обробляються серверною логікою.
- Є поглинання кульок, три AI-боти за замовчуванням, викидання маси, короткочасний speed booster і стартова маса наступного раунду.
- У перевіреному WebSocket-обробнику не виявлено реалізації поглинання інших гравців, розділення клітини на частини або зворотного злиття клітин.
- Рух обробляється під час надходження клієнтських `move`-повідомлень; окремого незалежного безперервного simulation tick у перевіреному `GameRoom` не виявлено.
- `updateBots` перебирає набір кульок для кожного бота; масштабування цього підходу треба перевірити профілюванням.

### Економіка

- Каталог `GAME_SHOP_ITEMS` має п'ять позицій: два бустери та три скіни.
- Ціни в коді: 120, 180, 250, 400 і 600 монет.
- Таблиця `VoidPlayerProfiles` створюється з `coins DEFAULT 0`; новий профіль повертає 0 монет.
- У перевірених маршрутах немає підтвердженої реалізації стартових 1000 золотих, п'яти найдорожчих бустерів, окремих звичайних ресурсів, квестів, щоденних нагород або лімітів фарму.

### UI / керування

- Нижня панель Mini App має п'ять вкладок: Грати, Інвентар, Магазин, Рейтинг, Налаштування.
- У наявному інтерфейсі немає 11 повноцінних вкладок із вимоги (зокрема окремих Бустерів, Завдань, Нагород, Досягнень, Профілю та Економіки).
- Джойстик існує як фіксований DOM-елемент. Поточний код реагує на pointer-події самого елемента; появу джойстика в місці першого дотику в нижній лівій чверті ще не підтверджено.
- Є запит Telegram fullscreen, але він залежить від підтримки версії SDK/платформи; звичайний браузер не гарантує примусового fullscreen або перехоплення системних жестів.
- Клієнт має локальні налаштування графіки та обмеження DPR до 1.5; це ще не доказ адаптивного профілювання FPS/CPU/GPU.

## 5. Ризики та пріоритети

| Пріоритет | Знахідка | Наступна перевірка / дія |
|---|---|---|
| P0 | Немає незалежного AI provider failover | Спроєктувати provider adapters і state handoff; перевірити доступні API та секрети без розкриття їхніх значень |
| P0 | Розділені deployment-гілки та дублікати Worker-коду | Зафіксувати production source of truth; diff API, D1 schema, bindings і workflows |
| P1 | Немає підтверджених split/merge/PvP механік | Спроєктувати серверну модель маси, клітин і зіткнень; додати тести |
| P1 | Рух залежить від клієнтських пакетів, окремого server tick не виявлено | Додати авторитетний server simulation loop/alarms і перевірити reconnect/recovery |
| P1 | Стартовий баланс не відповідає вимозі | Ввести версіоновану централізовану конфігурацію економіки та безпечну ініціалізацію нових профілів |
| P1 | П'ять вкладок замість 11 функціональних розділів | Розробити інформаційну архітектуру та реалізувати вкладки поетапно |
| P1 | Докази фізичного мобільного тестування відсутні | Автоматизовані browser tests + ручні перевірки Android/iOS/Telegram Mini App |
| P2 | Bot AI перебирає кульки на кожному оновленні | Профілювання, spatial partitioning, обмеження частоти й інкрементальна симуляція |

## 6. Ризики відкритих змін на момент аудиту

PR #41 `Fix mobile movement release and game canvas flicker` відкритий у базову гілку `feat/void-space-miniapp`. Для його коміту GitHub показав:
- GitHub Actions `validate`: success;
- Cloudflare Pages preview: success;
- Cloudflare Workers build: failure.

PR не вважається повністю перевіреним. Ймовірна причина Workers build failure вже звужена: Worker validation workflow також запускається для PR до `feat/void-space-miniapp`, але Pages-гілка не містить `wrangler.toml`, `wrangler.jsonc` або `game-room.js`, які є в активній Worker-гілці. Команда `wrangler deploy --dry-run` у такому checkout не має потрібної конфігурації/класу Durable Object. Це сильна гіпотеза з підтвердженої різниці дерев, але точний Cloudflare build log недоступний у GitHub-виводі, тому остаточну причину треба підтвердити в Cloudflare build logs. Pages preview успіх не доводить коректність Worker.

## 7. Межі та наступні етапи

Не перевірено в цьому аудиті: живі значення Cloudflare secrets, реальні квоти й тарифи AI-провайдерів, production D1 rows, Telegram webhook у реальному середовищі, фізичні пристрої, навантаження 32 одночасних гравців, зовнішню гру «Агарио: Голодные игры» та її невідомі механіки.

Наступний етап має бути окремим PR: узгодження джерел розгортання та контрактів Worker ↔ Mini App. Після цього — окремі PR для AI failover, серверної симуляції, економіки, UI й оптимізації. Production deploy дозволяти лише після повного набору перевірок відповідного етапу.
