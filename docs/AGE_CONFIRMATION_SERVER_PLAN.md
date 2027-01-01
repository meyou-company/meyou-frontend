# План: серверний захист від обходу підтвердження 18+

Статус: **реалізовано в окремих гілках, захист вимкнено** (`AGE_ACCESS_GATE=off`). Backend: `feat/age-access-gate`, Web: `feat/web-age-gate`,
Mobile: `feat/mobile-age-gate`. Чинний опис захисту — meyou-api `docs/AGE_ACCESS_GATE.md`; нижче — початковий план і обґрунтування.
`AGE_CONFIRMATION_REQUIRED` не активовано.
Перевірено за `origin/main`: meyou-api `730692d`, 01.01.2027.

## 1. Підтвердження віку ≠ перевірка віку

| | Самостійне підтвердження (є зараз) | Фактична перевірка віку (немає) |
|---|---|---|
| Що це | Галочка «Мені виповнилося 18 років» | Документ, банк/eID, оцінка віку зовнішнім провайдером |
| Що доводить | Людина **заявила**, що їй 18+ | Вік **підтвердило** незалежне джерело |
| Дані | `ageConfirmedAt`, `ageConfirmationSource` | Окремі поля, напр. `ageVerifiedAt`, `ageVerificationProvider` |
| Від чого захищає | Від використання без заяви про вік | Від неправдивої заяви |

Цей план гарантує лише одне: **без заяви 18+ API не працює**. Неповнолітній, який поставить галочку, пройде.
Так само введена дата народження 18+ є заявою, а не доказом. У текстах, звітах і магазинах застосунків не можна називати
це «верифікацією віку». Чи потрібна фактична перевірка в країнах роботи сервісу — питання до юриста; це окремий проєкт,
і його результат не слід записувати в `ageConfirmedAt`.

## 2. Що можна обійти зараз

| Запит напряму до API | Прапорець вимкнено (як зараз) | `AGE_CONFIRMATION_REQUIRED=true` |
|---|---|---|
| Реєстрація без `ageConfirmed` | 201, `ageConfirmedAt = null` | 400 |
| `profile/complete` без `ageConfirmed` | проходить | 400 |
| `PUT /users/profile` + `GET /users/profile/status` | профіль завершується неявно | не завершується |
| **Пост, пошук та інші дії без підтвердження** | **проходить** | **проходить** |

Останній рядок — головна прогалина: прапорець перевіряє дві форми, але не доступ. `JwtStrategy` перевіряє сесію, блокування
і стан акаунта, а `ageConfirmedAt` не читає жоден guard чи WebSocket gateway. Google-акаунт завжди створюється з `null`.

## 3. Рішення: заборона за замовчуванням + короткий список винятків

### 3.1. HTTP

`AuthGuard('jwt')` підключено приблизно у 120 місцях. Додавати поруч ще один guard ненадійно: новий endpoint легко забути.
`APP_GUARD` теж не підходить: глобальні guards працюють **до** `AuthGuard` контролера, коли `req.user` ще немає.

Тому — глобальний `AgeConfirmationInterceptor` (`APP_INTERCEPTOR`): він виконується після guards і до обробника.

```ts
intercept(ctx, next) {
  if (ctx.getType() !== 'http' || mode() === 'off') return next.handle();
  const user = ctx.switchToHttp().getRequest().user;
  // лише явний null: гість, webhook чи інша форма req.user не зачіпаються
  if (!user || user.ageConfirmedAt !== null) return next.handle();
  if (this.reflector.getAllAndOverride(ALLOW_WITHOUT_AGE, [ctx.getHandler(), ctx.getClass()])) return next.handle();
  this.metrics.count(route(ctx));                 // шаблон маршруту, без id та email
  if (mode() === 'observe') return next.handle();
  throw new ApiException('AGE_CONFIRMATION_REQUIRED', HttpStatus.FORBIDDEN);
}
```

- `ageConfirmedAt` уже входить у `safeUserSelect`, тож **додаткового запиту до БД немає**. Це слід закріпити тестом: якщо поле
  випаде з select, перевірка мовчки вимкнеться.
- Відповідь **403**, не 401: на 401 клієнти оновлюють токен або виходять з акаунта. У наявних формах лишається 400.
- Чинні guards, JWT, CSRF, MFA й ліміти не змінюються; нове правило лише додає обмеження.
- Окрема змінна `AGE_ACCESS_GATE=off|observe|enforce` (типово `off`), незалежна від `AGE_CONFIRMATION_REQUIRED`:
  правила форм і доступу вмикаються та відкочуються окремо.

### 3.2. Дозволено без підтвердження: `@AllowWithoutAgeConfirmation()`

| Навіщо | Endpoints |
|---|---|
| Підтвердити вік | `PATCH /users/me/age-confirmation`, `GET /users/me`, `GET /users/profile/status`, `POST /users/profile/complete` |
| Закінчити онбординг | `PATCH /users/me/accept-terms`, `PATCH /users/me/language`, `GET /users/username/check`, `POST`/`DELETE /users/avatar`, `/verification/*` |
| Сесія та безпека | `/auth/refresh`, `/auth/logout`, `/auth/logout-all`, `/auth/sessions*`, `/auth/security-events`, `/auth/totp/*`, `/auth/mfa/verify`, `POST /notifications/device-token/remove` |
| Підтримка | `/feedback/*` (крім адмінських), `POST /uploads/feedback-screenshot/presigned-url` |
| Видалити акаунт | `POST /users/me/reauth-code`, `POST /users/me/deletion`, `POST /users/me/deactivate`, `DELETE /users/me` |

Маршрути без JWT (вхід, скидання пароля, `/auth/reactivat*`, health, LiveKit webhook) не зачіпаються: у них немає `req.user`.
`PUT /users/profile` до списку **не** входить: онбординг іде через `profile/complete`.
10 маршрутів з `OptionalJwtAuthGuard` (перегляд профілю, відео, ефіру) доступні й гостям. Їх теж закрити для
непідтверджених акаунтів, але це не захист від перегляду: без токена вони відкриті. Закривати їх для гостей — окреме рішення.

### 3.3. Обхідні шляхи поза interceptor

1. **WebSocket** (`notifications.gateway`, `live-streams.gateway`): interceptor не бачить handshake. Додати `ageConfirmedAt` у `select`
   функції `hasNormalAccountAccess` і відхиляти `null` у режимі `enforce`. Підтвердження не відкликається, тому
   перевірки під час з'єднання досить.
2. **Підписані посилання** на медіа (`StoryMediaAccessGuard`, `LunaMediaAccessGuard`): за чинним посиланням `req.user` може не бути.
   Ризик низький: нове посилання непідтверджений акаунт уже не отримає.
3. **LiveKit і прямі завантаження**: токен, виданий до ввімкнення, діє до кінця свого строку.
4. **Неявне завершення** в `isProfileCompleted`: вимагати `ageConfirmedAt`, коли gate у режимі `enforce`.
5. **Адміністратори**: без винятку за роллю, адмін підтверджує вік один раз. Зробити це **до** `enforce`.

## 4. Чинні акаунти

- **Без backfill**: заповнити дату всім означало б записати заяву, якої людина не робила.
- Акаунт із підтвердженням нічого не помітить і повторно не підтверджує (дата не перезаписується).
- Акаунт без підтвердження при наступному відкритті бачить один екран. Дані, зв'язки й сесія зберігаються.
- Хто не заходить, лишається як є: нічого автоматично не видаляти. Чи показувати такі профілі іншим — продуктове рішення.

## 5. Сумісність клієнтів: що має бути до `enforce`

| | Web | Mobile |
|---|---|---|
| Галочка під час реєстрації | є | є |
| Галочка в онбордингу, якщо `null` | є | є |
| Разовий екран для завершеного профілю | є | є |
| Підтримка з цього екрана | є | є (`feat/mobile-age-gate`) |
| Видалення акаунта з цього екрана | є | є (`feat/mobile-age-gate`) |
| Підтримка, видалення, вихід з форми заповнення профілю | є (`feat/web-age-gate`) | є (`feat/mobile-age-gate`) |
| Загальна обробка `403 AGE_CONFIRMATION_REQUIRED` → оновити `/users/me` → екран | є (`feat/web-age-gate`) | є (`feat/mobile-age-gate`) |
| Не відкривати сокет і фонові запити до підтвердження | є (`feat/web-age-gate`) | є (`feat/mobile-age-gate`) |

Про сокет: Web на відключення сервером оновлює токен і підключається знову (спроби обмежені). Без зміни клієнта це дасть зайві запити.
Старі версії Mobile без екрана після `enforce` отримають 403 без зрозумілого виходу, тому спершу потрібне оновлення застосунку.

## 6. Етапи

| Етап | Дія | Умова переходу |
|---|---|---|
| 0 | Deploy цієї гілки Web | Нові реєстрації Web мають `ageConfirmedAt` |
| 1 | Web: 403 і сокет. Mobile: 403, сокет, підтримка й видалення на екрані | Релізи опубліковано |
| 2 | Backend PR: interceptor, декоратор, сокети, тести; `AGE_ACCESS_GATE=off` | CI зелений, поведінка не змінилася |
| 3 | `observe` на 7–14 днів | У метриці немає маршрутів із §3.2; частка непідтверджених активних акаунтів прийнятна |
| 4 | `AGE_CONFIRMATION_REQUIRED=true` | Немає зростання 400 на реєстрації |
| 5 | `enforce` | Адміни підтверджені, підтримку попереджено, видалення акаунта працює |

Видалення акаунта на сервері має власний перемикач `ACCOUNT_DELETION_REQUEST_ENABLED` (типово вимкнено: відповідь `403
ACCOUNT_DELETION_UNAVAILABLE`). До `enforce` переконатися, що в production він увімкнений, інакше виходу «видалити акаунт» не буде.

Оцінка для етапу 3 (лише читання, за окремим погодженням):

```sql
SELECT profile_completed, count(*) FROM users
WHERE deleted_at IS NULL AND age_confirmed_at IS NULL GROUP BY 1;
```

Назви колонок звірити зі схемою перед запуском. **Міграція БД не потрібна.** Кожна зміна ENV — окреме погодження.

**Відкат**: `AGE_ACCESS_GATE=off` і перезапуск. Дані не змінюються, збережені підтвердження лишаються.

## 7. Тести backend

- **Покриття маршрутів**: обійти всі контролери через `DiscoveryService` і звірити список винятків зі знімком. Новий
  endpoint автоматично закритий, а новий виняток видно в review.
- HTTP на ізольованому PostgreSQL: непідтверджений отримує 403 на пост, пошук, повідомлення, upload, live; 200 на кожен рядок §3.2.
- Повний шлях: 403 → `PATCH age-confirmation` → той самий токен одразу працює, без нового входу.
- Google: новий акаунт → 403 → `profile/complete` з `ageConfirmed: true` → доступ.
- Видалення: пароль, email-код (Google), 2FA — усе без підтвердження віку.
- Сокети обох gateways: відмова до підтвердження, з'єднання після.
- Режими `off` / `observe` / `enforce`; регресія sessions, CSRF, MFA, блокувань.

## 8. Рішення, які потрібні від власника

1. Чи показувати профілі непідтверджених акаунтів іншим до підтвердження.
2. Скільки триває `observe` і яка мінімальна версія Mobile.
3. Чи потрібна фактична перевірка віку (юрист, країни, провайдер, зберігання даних).
