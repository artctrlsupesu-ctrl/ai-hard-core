# ASTERION — платіжна архітектура

Статус: архітектурне рішення перед інтеграцією додаткових провайдерів. Жодні зовнішні платежі не вважаються підключеними, доки немає окремого клієнта, merchant-акаунта, секретів, серверної перевірки та успішних sandbox/live тестів.

## 1. Правило платформ

### Telegram Mini App

Для цифрових товарів і послуг, які продаються всередині Telegram-бота або Mini App, використовуємо виключно Telegram Stars (валюта XTR). Це стосується косметики, інвентарю, преміум-функцій, підписок та інших цифрових переваг. Користувач Android може придбати самі Telegram Stars через стандартну покупку Google Play у клієнті Telegram, а потім витратити ці Stars в ASTERION. Це не окремий прямий Google Play checkout від ASTERION. Не показувати в Telegram Mini App кнопки PayPal або Google Play Billing для купівлі таких предметів; не відкривати зовнішній checkout як обхід Stars.

Поточна реалізація Stars уже має:
- підписаний сервером invoice payload, прив'язаний до Telegram user ID, item ID та строку дії;
- перевірку ціни, валюти XTR і покупця на pre-checkout;
- перевірку successful_payment у Telegram webhook;
- унікальний Telegram charge ID та ідемпотентне зарахування;
- відновлення придбаних предметів.

### Окремий Android-застосунок

Якщо ASTERION буде випущений як самостійний Android-застосунок у Google Play, покупки цифрових товарів усередині цього Android-клієнта реалізовувати через Google Play Billing Library. Це окремий клієнт і окремий платіжний канал, а не кнопка Google Play усередині Telegram Mini App.

До інтеграції потрібно визначити Android applicationId, продуктову номенклатуру в Play Console, ліцензійних тестувальників і серверну перевірку purchase token через Google Play Developer API. Підтвердження на клієнті саме по собі ніколи не видає предмет. Потрібні серверна перевірка покупки, acknowledge/consume відповідно до типу товару, обробка повернень/відкликання та Real-time Developer Notifications.

Не переносити автоматично Play-покупки в Telegram-інвентар. Спільне використання придбаного цифрового контенту між Android-клієнтом і Telegram Mini App потребує окремої перевірки правил обох платформ до запуску такої функції.

### PayPal

PayPal Checkout можна додати на окрему вебсторінку ASTERION поза Telegram Mini App як незалежний канал. На першому етапі він призначений для добровільної підтримки проєкту без ігрових переваг/цифрових предметів. Не показувати PayPal як альтернативний спосіб купити предмети Telegram-магазину.

Якщо згодом потрібен окремий веб-магазин цифрового контенту, його каталог, умови використання та сумісність із Telegram/Google Play мають бути перевірені окремо. Не вважати PayPal оплату підтвердженою лише за redirect/return URL.

Серверний потік PayPal:
1. Worker створює order через PayPal Orders v2 з фіксованим серверним amount/currency і внутрішнім order ID.
2. Користувач переходить на approval URL, який повернув PayPal.
3. Worker самостійно виконує capture та перевіряє фінальний статус, суму, валюту й merchant account.
4. Webhook перевіряється через PayPal webhook signature verification API.
5. Повторні webhook/event ID обробляються ідемпотентно.
6. Повернення та dispute події журналюються; для будь-яких entitlement потрібен окремий reversal flow.

## 2. Єдина модель замовлень

Під час реалізації зовнішніх провайдерів додати узагальнений журнал транзакцій, не руйнуючи наявні таблиці сумісності `VoidStarsPayments` та `VoidInventory`.

Рекомендована модель:
- `PaymentOrders`: внутрішній UUID, account ID, provider, client scope, product ID, amount, currency, status, created/updated timestamps.
- `PaymentTransactions`: provider, provider transaction/order ID, order UUID, verified status, raw event hash, unique(provider, provider transaction ID).
- `PaymentEvents`: унікальний provider event ID, тип події, order UUID, оброблений timestamp, результат.
- `Entitlements`: account ID, product ID, scope (telegram / android / web), source order UUID, active/revoked status.

Усі суми та дозволені product ID беруться з серверного каталогу. Клієнт не може передавати довільну ціну, валюту, власника покупки або entitlement. Видача предмета й запис підтвердженої транзакції мають виконуватися атомарно в D1 batch/transaction із захистом від повторної доставки подій.

Поточні Telegram Stars залишаються чинним і самостійним каналом до окремого безпечного перенесення. Не видаляти й не перейменовувати старі таблиці, щоб не втратити покупки гравців.

## 3. Ідентичність і кросплатформність

Перед зовнішніми checkout потрібен внутрішній незмінний account ID, до якого прив'язуються підтверджені способи входу:
- Telegram user ID для Mini App;
- авторизований обліковий запис ASTERION для вебклієнта;
- Android app account / obfuscated account identifier для Google Play.

Не прив'язувати покупку лише до username, display name, email із клієнтського запиту чи переданого клієнтом Telegram ID. Не зливати облікові записи автоматично лише через однаковий email.

## 4. Секрети та безпека

Майбутні secrets зберігати тільки у Cloudflare Worker secrets:
- PayPal client ID/secret та webhook ID;
- Google Play service-account credentials / доступ до Android Publisher API;
- окремі ключі для тестового й production середовищ.

Не записувати секрети в GitHub, Mini App HTML, localStorage або логи. Не зберігати дані банківських карток. Всі callback-и перевіряти сервером; return URL не є доказом оплати.

## 5. Послідовність реалізації

1. Зберегти й перевірити поточний Telegram Stars потік та відновлення покупок.
2. Ввести внутрішній account ID і узагальнений order/transaction ledger із міграцією без втрати старого інвентарю.
3. Окремо створити вебсторінку підтримки ASTERION і PayPal Sandbox checkout для добровільної підтримки без ігрових бонусів.
4. Після рішення про самостійний Android-клієнт визначити applicationId, додати Google Play Billing та серверну перевірку purchase token у Play Console internal testing.
5. Перед кожним production запуском перевірити дублікати, відмови, повернення, відкликання, повторні webhook, відновлення покупки та підтримку користувачів.

## Офіційні правила й документація

- Telegram digital goods and services: https://core.telegram.org/bots/payments-stars
- Telegram Bot Platform Developer Terms, section 6.2: https://telegram.org/tos/bot-developers
- Google Play Payments policy: https://support.google.com/googleplay/android-developer/answer/10281818
- Google Play Billing: https://developer.android.com/google/play/billing
- PayPal Orders v2: https://developer.paypal.com/api/rest/integration/orders-api
- PayPal webhooks: https://developer.paypal.com/api/rest/webhooks
