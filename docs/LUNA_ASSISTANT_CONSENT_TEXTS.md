# Luna personal assistant: consent texts

**Status: draft. The texts need final legal approval before the assistant is switched on for the public.**

- Text version: `2026-12-19.2` (`LUNA_CONSENT_TEXT_VERSION` in `src/utils/lunaAssistant.js`, the same value as in the backend).
- The texts live in `src/i18n/locales/*.json`, block `lunaAssistant`. This file is a copy for the review.
- If the approved meaning differs from this draft, raise the version in the backend and here together: everybody is then asked again.
- After the approval set `LUNA_CONSENT_LEGAL_REVIEW_PENDING` to `false`.

## To decide in the legal review

- The legal basis and the wording for sending texts and numbers to OpenAI, including the transfer outside the EU.
- How long OpenAI keeps the data, and whether to name a period. The draft names none.
- Whether the privacy policy must describe the assistant before the launch.
- The minimum age for this feature.
- How long the record of given permissions is kept. The draft says: until the account is deleted.

## Proposal for stage 5 (not approved, not used anywhere)

The text `2026-12-19.2` speaks only of reports. It does not cover the strategy, content plans, ideas and drafts: the data is
the same and goes to the same provider, but for new purposes, together with the wishes the user types, and the results are
stored. So the backend keeps this generation switched off until a new version is approved. Nothing below is in the app.

Steps after the approval: put the text into all 8 languages, raise the version in the backend and here together (everybody
is asked again), then set `LUNA_CREATIONS_CONSENT_TEXT` on the server to the new version.

| Key                         | Proposed text (`uk`) |
| --------------------------- | -------------------- |
| `consent.aiTitle`           | ШІ-інструменти та OpenAI |
| `consent.aiBody`            | Лише коли ви самі запускаєте звіт, стратегію, контент-план, ідеї або чернетку, дозволені тексти й числа та ваші побажання надсилаються до OpenAI – зовнішнього постачальника ШІ. Для нових порад можуть використовуватися також попередні поради Луна. |
| `consent.withdrawBody`      | Один або всі дозволи можна відкликати будь-коли. Звіти, стратегії, контент-плани (також змінені вами), ідеї, невідредаговані чернетки та щоденні показники, створені на їх основі, буде видалено з LUNMEYO. Чернетки, які ви відредагували, і тексти, перенесені в редактор або опубліковані, залишаться вашими. Дані, уже передані OpenAI, звідси видалити неможливо. |

The texts of the withdrawal dialogs and `permissions.offBody` need the same addition. Both stores of the app (Web and Mobile)
have to change together, because the version is shared.

## Українська (`uk`)

### `intro`

- `title`: Ваш персональний помічник профілю
- `lead`: Лун може переглянути вашу сторінку, показати, що працює, і підказати наступний крок.
- `points.PROFILE`: Перевірити, наскільки заповнений профіль
- `points.POSTS`: Проаналізувати публікації та відгук на них
- `points.STORIES`: Показати, як переглядають ваші історії
- `points.VIDEOS`: Порівняти результати ваших відео
- `points.AUDIENCE`: Оцінити активність аудиторії
- `points.ADVICE`: Підготувати персональні рекомендації для контенту
- `honest`: Лун працює з текстами, форматами й числами. Що саме зображено на фото та відео, він не аналізує.
- `off`: Це добровільно. Нічого не дозволено, доки ви самі не оберете, а звичайний чат працює і без цього.
- `start`: Обрати дозволи
- `later`: Не зараз

### `consent`

- `title`: Що можна читати Луну?
- `lead`: Усе вимкнено. Увімкніть лише те, чим готові поділитися. Лун тільки радить: він нічого не публікує, не змінює і не видаляє.
- `draft`: Проєкт тексту: потребує остаточного юридичного погодження перед публічним запуском.
- `outdated`: Умови роботи помічника змінилися. Прочитайте їх ще раз і зробіть вибір знову. До того часу Лун нічого не читає.
- `reload`: Умови оновлено. Перезавантажте сторінку, щоб прочитати чинну версію.
- `reloadAction`: Перезавантажити сторінку
- `categories`: Категорії
- `all`: Вибрати всі
- `data.PROFILE`: Опис, «Про мене», професія, інтереси, хобі, мови, а також чи є у вас фото профілю та обкладинка.
- `data.POSTS`: Тексти й формати ваших публікацій; кількість вподобань, коментарів, збережень і репостів.
- `data.STORIES`: Тексти й формати ваших історій разом з архівом; кількість переглядів, реакцій і збережень.
- `data.VIDEOS`: Назви, описи й тривалість ваших відео; кількість переглядів, вподобань, коментарів і збережень.
- `data.AUDIENCE`: Кількість підписників і ваших підписок, а також щоденний підсумок від дня дозволу. Лише кількість, без імен.
- `data.RESTRICTED_CONTENT`: Читати також публікації, історії та відео, які бачать лише підписники, VIP, друзі або близькі друзі.
- `restrictedTitle`: Окремий дозвіл
- `onlyMe`: Контент «Лише я» Лун не читає ніколи. Без цього дозволу враховується тільки публічний контент. Історії за замовчуванням бачать підписники, тому частини з них може бракувати.
- `restrictedNeeds`: Спершу дозвольте публікації, історії або відео.
- `neverTitle`: До чого Лун ніколи не має доступу
- `neverBody`: Ці обмеження закладено на сервері. Вимкнути їх не може ніхто.
- `aiTitle`: ШІ-звіти та OpenAI
- `aiBody`: Лише коли ви самі запускаєте звіт, дозволені тексти й числа надсилаються до OpenAI – зовнішнього постачальника ШІ.
- `aiNotAnonymous`: Адреси, посилання, номери телефонів і подібні дані сервер вилучає з текстів там, де їх розпізнає. Це не повна анонімізація: імена, місця та інші подробиці з ваших текстів можуть залишитися. OpenAI може певний час зберігати отримані дані за власними умовами.
- `aiMedia`: Самі фото та відеофайли не надсилаються й не аналізуються.
- `withdrawTitle`: Ви можете передумати
- `withdrawBody`: Один або всі дозволи можна відкликати будь-коли. Звіти та щоденні показники, створені на їх основі, буде видалено з LUNMEYO. Дані, уже передані OpenAI, звідси видалити неможливо.
- `record`: Запис про те, які дозволи й коли ви надали, зберігається до видалення акаунта.
- `submit`: Дозволити вибране
- `chooseOne`: Оберіть хоча б одну категорію

### `never`

- `MESSENGER`: Приватні повідомлення в Messenger
- `GROUP_CHATS`: Групові чати
- `MESSAGE_ATTACHMENTS`: Вкладення в повідомленнях
- `VOICE_MESSAGES`: Голосові повідомлення
- `CALLS`: Історія дзвінків
- `WALLET`: Гаманець
- `PAYMENTS`: Платежі та транзакції
- `BANK_DETAILS`: Банківські дані
- `BALANCE_AND_INCOME`: Баланс і заробіток
- `PASSWORDS`: Паролі
- `SESSIONS_AND_TOKENS`: Сесії та токени
- `API_KEYS`: Ключі доступу й інші конфіденційні облікові дані
- `CONTACT_DETAILS`: Ваша електронна адреса й номер телефону
- `OTHER_USERS_PRIVATE_DATA`: Приватні дані інших користувачів
- `ONLY_ME_CONTENT`: Контент, який бачите лише ви

### `withdraw`

- `scopeTitle`: Відкликати доступ: {{name}}?
- `restrictedTitle`: Відкликати доступ до контенту з обмеженим доступом?
- `allTitle`: Відкликати всі дозволи?
- `scopeDeleted`: Усі звіти, які використовували цю категорію, та зібрані для неї щоденні показники буде видалено. Цю дію не можна скасувати.
- `restrictedDeleted`: Усі звіти, створені з цим контентом, буде видалено. Цю дію не можна скасувати.
- `allDeleted`: Усі звіти та зібрані щоденні показники буде видалено, а помічника вимкнено. Цю дію не можна скасувати.
- `chatStays`: Ваш звичайний чат із Луном залишиться.
- `provider`: Дані, уже передані OpenAI, звідси видалити неможливо.
- `confirm`: Відкликати

### `scopes`

- `PROFILE`: Профіль
- `POSTS`: Публікації
- `STORIES`: Історії
- `VIDEOS`: Відео
- `AUDIENCE`: Аудиторія
- `RESTRICTED_CONTENT`: Контент з обмеженим доступом

## English (`en`)

### `intro`

- `title`: Your personal profile assistant
- `lead`: Lun can look at your own page and show you what works and what to try next.
- `points.PROFILE`: Review how complete your profile is
- `points.POSTS`: Look at your posts and the response to them
- `points.STORIES`: Show how your Stories are viewed
- `points.VIDEOS`: Compare the results of your videos
- `points.AUDIENCE`: Follow the activity of your audience
- `points.ADVICE`: Prepare personal recommendations for your content
- `honest`: Lun works with texts, formats and numbers. It does not look at what is in your photos and videos.
- `off`: This is voluntary. Nothing is allowed until you choose it yourself, and the normal chat works without it.
- `start`: Choose permissions
- `later`: Not now

### `consent`

- `title`: What may Lun read?
- `lead`: Everything is switched off. Turn on only what you want to share. Lun only advises: it never publishes, edits or deletes anything.
- `draft`: Draft text: needs final legal approval before the public launch.
- `outdated`: The terms of the assistant have changed. Please read them again and choose once more. Until then Lun reads nothing.
- `reload`: The terms were updated. Reload the page to read the current version.
- `reloadAction`: Reload the page
- `categories`: Categories
- `all`: Select all
- `data.PROFILE`: Description, “About me”, profession, interests, hobbies, languages, and whether you have a profile photo and a cover.
- `data.POSTS`: Texts and formats of your posts; the number of likes, comments, saves and reposts.
- `data.STORIES`: Texts and formats of your Stories, including the archive; the number of views, reactions and saves.
- `data.VIDEOS`: Titles, descriptions and length of your videos; the number of views, likes, comments and saves.
- `data.AUDIENCE`: The number of followers and of accounts you follow, and a daily total from the day you allow it. Only totals, never names.
- `data.RESTRICTED_CONTENT`: Also read your posts, Stories and videos that only followers, VIPs, friends or close friends can see.
- `restrictedTitle`: Separate permission
- `onlyMe`: “Only me” content is never read. Without this permission only public content counts; Stories are visible to followers by default, so they may be missing.
- `restrictedNeeds`: First allow posts, Stories or videos.
- `neverTitle`: Lun never has access to
- `neverBody`: These limits are built into the server. Nobody can switch them off.
- `aiTitle`: AI reports and OpenAI
- `aiBody`: Only when you start a report yourself, the texts and numbers you allowed are sent to OpenAI, an external AI provider.
- `aiNotAnonymous`: Addresses, links, phone numbers and similar details are removed from the texts where the server recognises them. This is not full anonymisation: names, places and stories in your texts may remain. OpenAI may keep received data for a time under its own terms.
- `aiMedia`: The photos and video files themselves are not sent and not analysed.
- `withdrawTitle`: You can change your mind
- `withdrawBody`: You can withdraw one permission or all of them at any time. The reports and the follower history based on them are deleted from LUNMEYO. Data already sent to OpenAI cannot be deleted from here.
- `record`: A record of which permissions you gave and when is kept until your account is deleted.
- `submit`: Allow the selected
- `chooseOne`: Choose at least one category

### `never`

- `MESSENGER`: Private messages in Messenger
- `GROUP_CHATS`: Group chats
- `MESSAGE_ATTACHMENTS`: Message attachments
- `VOICE_MESSAGES`: Voice messages
- `CALLS`: Call history
- `WALLET`: Wallet
- `PAYMENTS`: Payments and transactions
- `BANK_DETAILS`: Bank details
- `BALANCE_AND_INCOME`: Balance and earnings
- `PASSWORDS`: Passwords
- `SESSIONS_AND_TOKENS`: Sessions and tokens
- `API_KEYS`: Access keys and other secret credentials
- `CONTACT_DETAILS`: Your email address and phone number
- `OTHER_USERS_PRIVATE_DATA`: Private data of other users
- `ONLY_ME_CONTENT`: Content that only you can see

### `withdraw`

- `scopeTitle`: Withdraw access: {{name}}?
- `restrictedTitle`: Withdraw access to content with limited access?
- `allTitle`: Withdraw all permissions?
- `scopeDeleted`: All reports that used this category and its collected history will be deleted. This cannot be undone.
- `restrictedDeleted`: All reports made with this content will be deleted. This cannot be undone.
- `allDeleted`: All reports and the collected history will be deleted, and the assistant will be switched off. This cannot be undone.
- `chatStays`: Your normal chat with Lun stays.
- `provider`: Data already sent to OpenAI cannot be deleted from here.
- `confirm`: Withdraw

### `scopes`

- `PROFILE`: Profile
- `POSTS`: Posts
- `STORIES`: Stories
- `VIDEOS`: Videos
- `AUDIENCE`: Audience
- `RESTRICTED_CONTENT`: Content with limited access

## Русский (`ru`)

### `intro`

- `title`: Ваш персональный помощник профиля
- `lead`: Лун может посмотреть вашу страницу, показать, что работает, и подсказать следующий шаг.
- `points.PROFILE`: Проверить, насколько заполнен профиль
- `points.POSTS`: Проанализировать публикации и отклик на них
- `points.STORIES`: Показать, как смотрят ваши истории
- `points.VIDEOS`: Сравнить результаты ваших видео
- `points.AUDIENCE`: Оценить активность аудитории
- `points.ADVICE`: Подготовить персональные рекомендации для контента
- `honest`: Лун работает с текстами, форматами и числами. Что именно изображено на фото и видео, он не анализирует.
- `off`: Это добровольно. Ничего не разрешено, пока вы сами не выберете, а обычный чат работает и без этого.
- `start`: Выбрать разрешения
- `later`: Не сейчас

### `consent`

- `title`: Что можно читать Луну?
- `lead`: Всё выключено. Включите только то, чем готовы поделиться. Лун только советует: он ничего не публикует, не меняет и не удаляет.
- `draft`: Проект текста: требует окончательного юридического согласования перед публичным запуском.
- `outdated`: Условия работы помощника изменились. Прочитайте их ещё раз и сделайте выбор заново. До этого Лун ничего не читает.
- `reload`: Условия обновлены. Перезагрузите страницу, чтобы прочитать действующую версию.
- `reloadAction`: Перезагрузить страницу
- `categories`: Категории
- `all`: Выбрать все
- `data.PROFILE`: Описание, «Обо мне», профессия, интересы, хобби, языки, а также есть ли у вас фото профиля и обложка.
- `data.POSTS`: Тексты и форматы ваших публикаций; количество отметок «Нравится», комментариев, сохранений и репостов.
- `data.STORIES`: Тексты и форматы ваших историй вместе с архивом; количество просмотров, реакций и сохранений.
- `data.VIDEOS`: Названия, описания и длительность ваших видео; количество просмотров, отметок «Нравится», комментариев и сохранений.
- `data.AUDIENCE`: Количество подписчиков и ваших подписок, а также ежедневный итог со дня разрешения. Только количество, без имён.
- `data.RESTRICTED_CONTENT`: Читать также публикации, истории и видео, которые видят только подписчики, VIP, друзья или близкие друзья.
- `restrictedTitle`: Отдельное разрешение
- `onlyMe`: Контент «Только я» Лун не читает никогда. Без этого разрешения учитывается только публичный контент. Истории по умолчанию видят подписчики, поэтому части из них может не хватать.
- `restrictedNeeds`: Сначала разрешите публикации, истории или видео.
- `neverTitle`: К чему Лун никогда не имеет доступа
- `neverBody`: Эти ограничения заложены на сервере. Отключить их не может никто.
- `aiTitle`: ИИ-отчёты и OpenAI
- `aiBody`: Только когда вы сами запускаете отчёт, разрешённые тексты и числа отправляются в OpenAI – внешнему поставщику ИИ.
- `aiNotAnonymous`: Адреса, ссылки, номера телефонов и подобные данные сервер удаляет из текстов там, где их распознаёт. Это не полная анонимизация: имена, места и другие подробности из ваших текстов могут остаться. OpenAI может некоторое время хранить полученные данные по собственным условиям.
- `aiMedia`: Сами фото и видеофайлы не отправляются и не анализируются.
- `withdrawTitle`: Вы можете передумать
- `withdrawBody`: Одно или все разрешения можно отозвать в любое время. Отчёты и ежедневные показатели, созданные на их основе, будут удалены из LUNMEYO. Данные, уже переданные OpenAI, отсюда удалить невозможно.
- `record`: Запись о том, какие разрешения и когда вы дали, хранится до удаления аккаунта.
- `submit`: Разрешить выбранное
- `chooseOne`: Выберите хотя бы одну категорию

### `never`

- `MESSENGER`: Личные сообщения в Messenger
- `GROUP_CHATS`: Групповые чаты
- `MESSAGE_ATTACHMENTS`: Вложения в сообщениях
- `VOICE_MESSAGES`: Голосовые сообщения
- `CALLS`: История звонков
- `WALLET`: Кошелёк
- `PAYMENTS`: Платежи и транзакции
- `BANK_DETAILS`: Банковские данные
- `BALANCE_AND_INCOME`: Баланс и заработок
- `PASSWORDS`: Пароли
- `SESSIONS_AND_TOKENS`: Сессии и токены
- `API_KEYS`: Ключи доступа и другие конфиденциальные учётные данные
- `CONTACT_DETAILS`: Ваш адрес электронной почты и номер телефона
- `OTHER_USERS_PRIVATE_DATA`: Личные данные других пользователей
- `ONLY_ME_CONTENT`: Контент, который видите только вы

### `withdraw`

- `scopeTitle`: Отозвать доступ: {{name}}?
- `restrictedTitle`: Отозвать доступ к контенту с ограниченным доступом?
- `allTitle`: Отозвать все разрешения?
- `scopeDeleted`: Все отчёты, которые использовали эту категорию, и собранные для неё ежедневные показатели будут удалены. Это нельзя отменить.
- `restrictedDeleted`: Все отчёты, созданные с этим контентом, будут удалены. Это нельзя отменить.
- `allDeleted`: Все отчёты и собранные ежедневные показатели будут удалены, а помощник отключён. Это нельзя отменить.
- `chatStays`: Ваш обычный чат с Луном останется.
- `provider`: Данные, уже переданные OpenAI, отсюда удалить невозможно.
- `confirm`: Отозвать

### `scopes`

- `PROFILE`: Профиль
- `POSTS`: Публикации
- `STORIES`: Истории
- `VIDEOS`: Видео
- `AUDIENCE`: Аудитория
- `RESTRICTED_CONTENT`: Контент с ограниченным доступом

## Français (`fr`)

### `intro`

- `title`: Votre assistant de profil personnel
- `lead`: Lun peut regarder votre page, montrer ce qui fonctionne et proposer la prochaine étape.
- `points.PROFILE`: Vérifier si votre profil est complet
- `points.POSTS`: Étudier vos publications et les réactions
- `points.STORIES`: Montrer comment vos stories sont vues
- `points.VIDEOS`: Comparer les résultats de vos vidéos
- `points.AUDIENCE`: Suivre l’activité de votre audience
- `points.ADVICE`: Préparer des recommandations personnelles pour votre contenu
- `honest`: Lun travaille avec des textes, des formats et des chiffres. Il n’analyse pas ce que montrent vos photos et vidéos.
- `off`: C’est facultatif. Rien n’est autorisé tant que vous ne l’avez pas choisi, et le chat habituel fonctionne sans cela.
- `start`: Choisir les autorisations
- `later`: Pas maintenant

### `consent`

- `title`: Que peut lire Lun ?
- `lead`: Tout est désactivé. Activez uniquement ce que vous voulez partager. Lun se contente de conseiller : il ne publie, ne modifie et ne supprime rien.
- `draft`: Projet de texte : validation juridique finale requise avant le lancement public.
- `outdated`: Les conditions de l’assistant ont changé. Relisez-les et faites de nouveau votre choix. D’ici là, Lun ne lit rien.
- `reload`: Les conditions ont été mises à jour. Rechargez la page pour lire la version actuelle.
- `reloadAction`: Recharger la page
- `categories`: Catégories
- `all`: Tout sélectionner
- `data.PROFILE`: Présentation, « À propos de moi », métier, centres d’intérêt, loisirs, langues, et la présence d’une photo de profil et d’une couverture.
- `data.POSTS`: Textes et formats de vos publications ; nombre de mentions J’aime, de commentaires, d’enregistrements et de partages.
- `data.STORIES`: Textes et formats de vos stories, archives comprises ; nombre de vues, de réactions et d’enregistrements.
- `data.VIDEOS`: Titres, descriptions et durée de vos vidéos ; nombre de vues, de mentions J’aime, de commentaires et d’enregistrements.
- `data.AUDIENCE`: Nombre d’abonnés et d’abonnements, et un total quotidien à partir du jour de l’autorisation. Uniquement des totaux, jamais de noms.
- `data.RESTRICTED_CONTENT`: Lire aussi les publications, stories et vidéos visibles seulement par les abonnés, les VIP, les amis ou les amis proches.
- `restrictedTitle`: Autorisation séparée
- `onlyMe`: Le contenu « Moi uniquement » n’est jamais lu. Sans cette autorisation, seul le contenu public compte. Par défaut, les stories sont visibles par les abonnés ; certaines peuvent donc manquer.
- `restrictedNeeds`: Autorisez d’abord les publications, les stories ou les vidéos.
- `neverTitle`: Lun n’a jamais accès à
- `neverBody`: Ces limites sont intégrées au serveur. Personne ne peut les désactiver.
- `aiTitle`: Rapports IA et OpenAI
- `aiBody`: Uniquement lorsque vous lancez vous-même un rapport, les textes et les chiffres autorisés sont envoyés à OpenAI, un fournisseur d’IA externe.
- `aiNotAnonymous`: Les adresses, liens, numéros de téléphone et données similaires sont retirés des textes lorsque le serveur les reconnaît. Ce n’est pas une anonymisation complète : des noms, des lieux et d’autres détails peuvent rester dans vos textes. OpenAI peut conserver les données reçues pendant un certain temps selon ses propres conditions.
- `aiMedia`: Les photos et fichiers vidéo eux-mêmes ne sont ni envoyés ni analysés.
- `withdrawTitle`: Vous pouvez changer d’avis
- `withdrawBody`: Vous pouvez retirer une autorisation ou toutes à tout moment. Les rapports et l’historique des abonnés qui en dépendent sont supprimés de LUNMEYO. Les données déjà envoyées à OpenAI ne peuvent pas être supprimées d’ici.
- `record`: Une trace des autorisations données et de leur date est conservée jusqu’à la suppression de votre compte.
- `submit`: Autoriser la sélection
- `chooseOne`: Choisissez au moins une catégorie

### `never`

- `MESSENGER`: Messages privés dans Messenger
- `GROUP_CHATS`: Discussions de groupe
- `MESSAGE_ATTACHMENTS`: Pièces jointes des messages
- `VOICE_MESSAGES`: Messages vocaux
- `CALLS`: Historique des appels
- `WALLET`: Portefeuille
- `PAYMENTS`: Paiements et transactions
- `BANK_DETAILS`: Coordonnées bancaires
- `BALANCE_AND_INCOME`: Solde et revenus
- `PASSWORDS`: Mots de passe
- `SESSIONS_AND_TOKENS`: Sessions et jetons
- `API_KEYS`: Clés d’accès et autres identifiants confidentiels
- `CONTACT_DETAILS`: Votre adresse e-mail et votre numéro de téléphone
- `OTHER_USERS_PRIVATE_DATA`: Données privées des autres utilisateurs
- `ONLY_ME_CONTENT`: Contenu que vous êtes seul à voir

### `withdraw`

- `scopeTitle`: Retirer l’accès : {{name}} ?
- `restrictedTitle`: Retirer l’accès au contenu à accès limité ?
- `allTitle`: Retirer toutes les autorisations ?
- `scopeDeleted`: Tous les rapports qui ont utilisé cette catégorie et son historique collecté seront supprimés. Cette action est irréversible.
- `restrictedDeleted`: Tous les rapports créés avec ce contenu seront supprimés. Cette action est irréversible.
- `allDeleted`: Tous les rapports et l’historique collecté seront supprimés, et l’assistant sera désactivé. Cette action est irréversible.
- `chatStays`: Votre chat habituel avec Lun est conservé.
- `provider`: Les données déjà envoyées à OpenAI ne peuvent pas être supprimées d’ici.
- `confirm`: Retirer

### `scopes`

- `PROFILE`: Profil
- `POSTS`: Publications
- `STORIES`: Stories et archives
- `VIDEOS`: Vidéos
- `AUDIENCE`: Abonnés
- `RESTRICTED_CONTENT`: Contenu à accès limité

## Español (`es`)

### `intro`

- `title`: Tu asistente personal de perfil
- `lead`: Lun puede mirar tu página, mostrarte qué funciona y sugerirte el siguiente paso.
- `points.PROFILE`: Revisar si tu perfil está completo
- `points.POSTS`: Analizar tus publicaciones y la respuesta que reciben
- `points.STORIES`: Mostrar cómo se ven tus historias
- `points.VIDEOS`: Comparar los resultados de tus vídeos
- `points.AUDIENCE`: Seguir la actividad de tu audiencia
- `points.ADVICE`: Preparar recomendaciones personales para tu contenido
- `honest`: Lun trabaja con textos, formatos y números. No analiza lo que aparece en tus fotos y vídeos.
- `off`: Es voluntario. Nada está permitido hasta que tú lo elijas, y el chat normal funciona sin esto.
- `start`: Elegir permisos
- `later`: Ahora no

### `consent`

- `title`: ¿Qué puede leer Lun?
- `lead`: Todo está desactivado. Activa solo lo que quieras compartir. Lun solo aconseja: no publica, no edita y no elimina nada.
- `draft`: Borrador: requiere aprobación legal definitiva antes del lanzamiento público.
- `outdated`: Las condiciones del asistente han cambiado. Léelas de nuevo y vuelve a elegir. Hasta entonces Lun no lee nada.
- `reload`: Las condiciones se han actualizado. Recarga la página para leer la versión vigente.
- `reloadAction`: Recargar la página
- `categories`: Categorías
- `all`: Seleccionar todo
- `data.PROFILE`: Descripción, «Sobre mí», profesión, intereses, aficiones, idiomas y si tienes foto de perfil y portada.
- `data.POSTS`: Textos y formatos de tus publicaciones; número de me gusta, comentarios, guardados y republicaciones.
- `data.STORIES`: Textos y formatos de tus historias, incluido el archivo; número de visualizaciones, reacciones y guardados.
- `data.VIDEOS`: Títulos, descripciones y duración de tus vídeos; número de visualizaciones, me gusta, comentarios y guardados.
- `data.AUDIENCE`: Número de seguidores y de cuentas que sigues, y un total diario desde el día del permiso. Solo totales, nunca nombres.
- `data.RESTRICTED_CONTENT`: Leer también publicaciones, historias y vídeos que solo ven los seguidores, VIP, amigos o mejores amigos.
- `restrictedTitle`: Permiso aparte
- `onlyMe`: El contenido «Solo yo» nunca se lee. Sin este permiso solo cuenta el contenido público. Por defecto, las historias las ven los seguidores, así que pueden faltar algunas.
- `restrictedNeeds`: Primero permite publicaciones, historias o vídeos.
- `neverTitle`: Lun nunca tiene acceso a
- `neverBody`: Estos límites están integrados en el servidor. Nadie puede desactivarlos.
- `aiTitle`: Informes con IA y OpenAI
- `aiBody`: Solo cuando tú inicias un informe, los textos y números permitidos se envían a OpenAI, un proveedor externo de IA.
- `aiNotAnonymous`: Las direcciones, enlaces, números de teléfono y datos similares se eliminan de los textos cuando el servidor los reconoce. No es una anonimización completa: pueden quedar nombres, lugares y otros detalles de tus textos. OpenAI puede conservar los datos recibidos durante un tiempo según sus propias condiciones.
- `aiMedia`: Las fotos y los archivos de vídeo en sí no se envían ni se analizan.
- `withdrawTitle`: Puedes cambiar de opinión
- `withdrawBody`: Puedes retirar un permiso o todos en cualquier momento. Los informes y el historial de seguidores basados en ellos se eliminan de LUNMEYO. Los datos ya enviados a OpenAI no se pueden eliminar desde aquí.
- `record`: Se conserva un registro de qué permisos diste y cuándo hasta que se elimine tu cuenta.
- `submit`: Permitir lo seleccionado
- `chooseOne`: Elige al menos una categoría

### `never`

- `MESSENGER`: Mensajes privados en Messenger
- `GROUP_CHATS`: Chats de grupo
- `MESSAGE_ATTACHMENTS`: Archivos adjuntos de los mensajes
- `VOICE_MESSAGES`: Mensajes de voz
- `CALLS`: Historial de llamadas
- `WALLET`: Monedero
- `PAYMENTS`: Pagos y transacciones
- `BANK_DETAILS`: Datos bancarios
- `BALANCE_AND_INCOME`: Saldo e ingresos
- `PASSWORDS`: Contraseñas
- `SESSIONS_AND_TOKENS`: Sesiones y tokens
- `API_KEYS`: Claves de acceso y otras credenciales confidenciales
- `CONTACT_DETAILS`: Tu correo electrónico y número de teléfono
- `OTHER_USERS_PRIVATE_DATA`: Datos privados de otros usuarios
- `ONLY_ME_CONTENT`: Contenido que solo ves tú

### `withdraw`

- `scopeTitle`: ¿Retirar el acceso: {{name}}?
- `restrictedTitle`: ¿Retirar el acceso al contenido de acceso limitado?
- `allTitle`: ¿Retirar todos los permisos?
- `scopeDeleted`: Se eliminarán todos los informes que usaron esta categoría y su historial recopilado. Esto no se puede deshacer.
- `restrictedDeleted`: Se eliminarán todos los informes hechos con este contenido. Esto no se puede deshacer.
- `allDeleted`: Se eliminarán todos los informes y el historial recopilado, y el asistente se desactivará. Esto no se puede deshacer.
- `chatStays`: Tu chat normal con Lun se conserva.
- `provider`: Los datos ya enviados a OpenAI no se pueden eliminar desde aquí.
- `confirm`: Retirar

### `scopes`

- `PROFILE`: Perfil
- `POSTS`: Publicaciones
- `STORIES`: Historias
- `VIDEOS`: Vídeos
- `AUDIENCE`: Audiencia
- `RESTRICTED_CONTENT`: Contenido de acceso limitado

## Türkçe (`tr`)

### `intro`

- `title`: Kişisel profil asistanınız
- `lead`: Lun sayfanıza bakabilir, neyin işe yaradığını gösterebilir ve sonraki adımı önerebilir.
- `points.PROFILE`: Profilinizin ne kadar dolu olduğunu incelemek
- `points.POSTS`: Gönderilerinizi ve aldıkları tepkiyi incelemek
- `points.STORIES`: Hikâyelerinizin nasıl izlendiğini göstermek
- `points.VIDEOS`: Videolarınızın sonuçlarını karşılaştırmak
- `points.AUDIENCE`: Kitlenizin etkinliğini izlemek
- `points.ADVICE`: İçeriğiniz için kişisel öneriler hazırlamak
- `honest`: Lun metinler, biçimler ve sayılarla çalışır. Fotoğraf ve videolarınızda ne olduğunu incelemez.
- `off`: Bu isteğe bağlıdır. Siz seçene kadar hiçbir şeye izin verilmez ve normal sohbet bu olmadan da çalışır.
- `start`: İzinleri seç
- `later`: Şimdi değil

### `consent`

- `title`: Lun neleri okuyabilir?
- `lead`: Her şey kapalı. Yalnızca paylaşmak istediklerinizi açın. Lun yalnızca öneri verir: hiçbir şeyi yayınlamaz, değiştirmez veya silmez.
- `draft`: Taslak metin: herkese açılmadan önce son hukuki onay gerekir.
- `outdated`: Asistanın koşulları değişti. Lütfen yeniden okuyun ve tekrar seçin. O zamana kadar Lun hiçbir şey okumaz.
- `reload`: Koşullar güncellendi. Geçerli sürümü okumak için sayfayı yenileyin.
- `reloadAction`: Sayfayı yenile
- `categories`: Kategoriler
- `all`: Tümünü seç
- `data.PROFILE`: Açıklama, “Hakkımda”, meslek, ilgi alanları, hobiler, diller ve profil fotoğrafınız ile kapağınızın olup olmadığı.
- `data.POSTS`: Gönderilerinizin metinleri ve biçimleri; beğeni, yorum, kaydetme ve yeniden paylaşım sayısı.
- `data.STORIES`: Arşiv dahil hikâyelerinizin metinleri ve biçimleri; görüntülenme, tepki ve kaydetme sayısı.
- `data.VIDEOS`: Videolarınızın başlıkları, açıklamaları ve süresi; görüntülenme, beğeni, yorum ve kaydetme sayısı.
- `data.AUDIENCE`: Takipçi ve takip edilen hesap sayısı ile izin gününden itibaren günlük toplam. Yalnızca sayılar, asla isimler.
- `data.RESTRICTED_CONTENT`: Yalnızca takipçilerin, VIP’lerin, arkadaşların veya yakın arkadaşların görebildiği gönderileri, hikâyeleri ve videoları da okumak.
- `restrictedTitle`: Ayrı izin
- `onlyMe`: “Yalnızca ben” içeriği asla okunmaz. Bu izin olmadan yalnızca herkese açık içerik sayılır. Hikâyeler varsayılan olarak takipçilere görünür, bu yüzden bazıları eksik olabilir.
- `restrictedNeeds`: Önce gönderilere, hikâyelere veya videolara izin verin.
- `neverTitle`: Lun’un asla erişemediği veriler
- `neverBody`: Bu sınırlar sunucuya yerleştirilmiştir. Kimse kapatamaz.
- `aiTitle`: YZ raporları ve OpenAI
- `aiBody`: Yalnızca siz bir rapor başlattığınızda, izin verdiğiniz metinler ve sayılar harici yapay zekâ sağlayıcısı OpenAI’a gönderilir.
- `aiNotAnonymous`: Adresler, bağlantılar, telefon numaraları ve benzeri bilgiler, sunucunun tanıdığı yerlerde metinlerden çıkarılır. Bu tam bir anonimleştirme değildir: metinlerinizdeki isimler, yerler ve diğer ayrıntılar kalabilir. OpenAI aldığı verileri kendi koşullarına göre bir süre saklayabilir.
- `aiMedia`: Fotoğrafların ve video dosyalarının kendisi gönderilmez ve incelenmez.
- `withdrawTitle`: Fikrinizi değiştirebilirsiniz
- `withdrawBody`: Bir izni veya tüm izinleri istediğiniz zaman geri alabilirsiniz. Bunlara dayanan raporlar ve takipçi geçmişi LUNMEYO’dan silinir. OpenAI’a gönderilmiş veriler buradan silinemez.
- `record`: Hangi izinleri ne zaman verdiğinizin kaydı, hesabınız silinene kadar saklanır.
- `submit`: Seçilenlere izin ver
- `chooseOne`: En az bir kategori seçin

### `never`

- `MESSENGER`: Messenger’daki özel mesajlar
- `GROUP_CHATS`: Grup sohbetleri
- `MESSAGE_ATTACHMENTS`: Mesaj ekleri
- `VOICE_MESSAGES`: Sesli mesajlar
- `CALLS`: Arama geçmişi
- `WALLET`: Cüzdan
- `PAYMENTS`: Ödemeler ve işlemler
- `BANK_DETAILS`: Banka bilgileri
- `BALANCE_AND_INCOME`: Bakiye ve kazanç
- `PASSWORDS`: Şifreler
- `SESSIONS_AND_TOKENS`: Oturumlar ve jetonlar
- `API_KEYS`: Erişim anahtarları ve diğer gizli kimlik bilgileri
- `CONTACT_DETAILS`: E-posta adresiniz ve telefon numaranız
- `OTHER_USERS_PRIVATE_DATA`: Diğer kullanıcıların özel verileri
- `ONLY_ME_CONTENT`: Yalnızca sizin gördüğünüz içerik

### `withdraw`

- `scopeTitle`: Erişim geri alınsın mı: {{name}}?
- `restrictedTitle`: Sınırlı erişimli içerik izni geri alınsın mı?
- `allTitle`: Tüm izinler geri alınsın mı?
- `scopeDeleted`: Bu kategoriyi kullanan tüm raporlar ve toplanan geçmişi silinecek. Bu işlem geri alınamaz.
- `restrictedDeleted`: Bu içerikle hazırlanan tüm raporlar silinecek. Bu işlem geri alınamaz.
- `allDeleted`: Tüm raporlar ve toplanan geçmiş silinecek, asistan kapatılacak. Bu işlem geri alınamaz.
- `chatStays`: Lun ile normal sohbetiniz kalır.
- `provider`: OpenAI’a gönderilmiş veriler buradan silinemez.
- `confirm`: Geri al

### `scopes`

- `PROFILE`: Profil
- `POSTS`: Gönderiler
- `STORIES`: Hikâyeler
- `VIDEOS`: Videolar
- `AUDIENCE`: Kitle
- `RESTRICTED_CONTENT`: Sınırlı erişimli içerik

## Čeština (`cs`)

### `intro`

- `title`: Váš osobní asistent profilu
- `lead`: Lun se může podívat na vaši stránku, ukázat, co funguje, a poradit další krok.
- `points.PROFILE`: Zkontrolovat, jak je profil vyplněný
- `points.POSTS`: Projít příspěvky a ohlas na ně
- `points.STORIES`: Ukázat, jak lidé sledují vaše příběhy
- `points.VIDEOS`: Porovnat výsledky vašich videí
- `points.AUDIENCE`: Sledovat aktivitu publika
- `points.ADVICE`: Připravit osobní doporučení pro váš obsah
- `honest`: Lun pracuje s texty, formáty a čísly. Co je na fotkách a videích, neanalyzuje.
- `off`: Je to dobrovolné. Nic není povoleno, dokud si sami nevyberete, a běžný chat funguje i bez toho.
- `start`: Vybrat oprávnění
- `later`: Teď ne

### `consent`

- `title`: Co smí Lun číst?
- `lead`: Vše je vypnuté. Zapněte jen to, co chcete sdílet. Lun pouze radí: nic nezveřejňuje, neupravuje ani nemaže.
- `draft`: Návrh textu: před veřejným spuštěním vyžaduje konečné právní schválení.
- `outdated`: Podmínky asistenta se změnily. Přečtěte si je prosím znovu a vyberte ještě jednou. Do té doby Lun nic nečte.
- `reload`: Podmínky byly aktualizovány. Načtěte stránku znovu, abyste si přečetli platnou verzi.
- `reloadAction`: Načíst stránku znovu
- `categories`: Kategorie
- `all`: Vybrat vše
- `data.PROFILE`: Popis, „O mně“, povolání, zájmy, koníčky, jazyky a to, zda máte profilovou fotku a titulní obrázek.
- `data.POSTS`: Texty a formáty vašich příspěvků; počet označení „To se mi líbí“, komentářů, uložení a sdílení.
- `data.STORIES`: Texty a formáty vašich příběhů včetně archivu; počet zhlédnutí, reakcí a uložení.
- `data.VIDEOS`: Názvy, popisy a délka vašich videí; počet zhlédnutí, označení „To se mi líbí“, komentářů a uložení.
- `data.AUDIENCE`: Počet sledujících a účtů, které sledujete, a denní součet ode dne povolení. Pouze počty, nikdy jména.
- `data.RESTRICTED_CONTENT`: Číst také příspěvky, příběhy a videa, která vidí jen sledující, VIP, přátelé nebo blízcí přátelé.
- `restrictedTitle`: Samostatné oprávnění
- `onlyMe`: Obsah „Pouze já“ Lun nikdy nečte. Bez tohoto oprávnění se počítá jen veřejný obsah. Příběhy standardně vidí sledující, proto mohou některé chybět.
- `restrictedNeeds`: Nejprve povolte příspěvky, příběhy nebo videa.
- `neverTitle`: K čemu Lun nikdy nemá přístup
- `neverBody`: Tato omezení jsou zabudovaná na serveru. Nikdo je nemůže vypnout.
- `aiTitle`: AI zprávy a OpenAI
- `aiBody`: Jen když sami spustíte zprávu, odešlou se povolené texty a čísla společnosti OpenAI, externímu poskytovateli AI.
- `aiNotAnonymous`: Adresy, odkazy, telefonní čísla a podobné údaje server z textů odstraní tam, kde je rozpozná. Nejde o úplnou anonymizaci: jména, místa a další podrobnosti ve vašich textech mohou zůstat. OpenAI může přijaté údaje po určitou dobu uchovávat podle vlastních podmínek.
- `aiMedia`: Samotné fotky a videosoubory se neodesílají ani neanalyzují.
- `withdrawTitle`: Můžete si to rozmyslet
- `withdrawBody`: Jedno nebo všechna oprávnění můžete kdykoli odvolat. Zprávy a historie sledujících, které z nich vznikly, budou z LUNMEYO smazány. Údaje již odeslané do OpenAI odtud smazat nelze.
- `record`: Záznam o tom, která oprávnění jste udělili a kdy, se uchovává do smazání účtu.
- `submit`: Povolit vybrané
- `chooseOne`: Vyberte alespoň jednu kategorii

### `never`

- `MESSENGER`: Soukromé zprávy v Messengeru
- `GROUP_CHATS`: Skupinové chaty
- `MESSAGE_ATTACHMENTS`: Přílohy zpráv
- `VOICE_MESSAGES`: Hlasové zprávy
- `CALLS`: Historie hovorů
- `WALLET`: Peněženka
- `PAYMENTS`: Platby a transakce
- `BANK_DETAILS`: Bankovní údaje
- `BALANCE_AND_INCOME`: Zůstatek a výdělek
- `PASSWORDS`: Hesla
- `SESSIONS_AND_TOKENS`: Relace a tokeny
- `API_KEYS`: Přístupové klíče a další tajné přihlašovací údaje
- `CONTACT_DETAILS`: Váš e-mail a telefonní číslo
- `OTHER_USERS_PRIVATE_DATA`: Soukromé údaje jiných uživatelů
- `ONLY_ME_CONTENT`: Obsah, který vidíte jen vy

### `withdraw`

- `scopeTitle`: Odvolat přístup: {{name}}?
- `restrictedTitle`: Odvolat přístup k obsahu s omezeným přístupem?
- `allTitle`: Odvolat všechna oprávnění?
- `scopeDeleted`: Všechny zprávy, které tuto kategorii využily, a její nasbíraná historie budou smazány. Tuto akci nelze vrátit.
- `restrictedDeleted`: Všechny zprávy vytvořené s tímto obsahem budou smazány. Tuto akci nelze vrátit.
- `allDeleted`: Všechny zprávy a nasbíraná historie budou smazány a asistent se vypne. Tuto akci nelze vrátit.
- `chatStays`: Váš běžný chat s Lunem zůstane.
- `provider`: Údaje již odeslané do OpenAI odtud smazat nelze.
- `confirm`: Odvolat

### `scopes`

- `PROFILE`: Profil
- `POSTS`: Příspěvky
- `STORIES`: Příběhy
- `VIDEOS`: Videa
- `AUDIENCE`: Publikum
- `RESTRICTED_CONTENT`: Obsah s omezeným přístupem

## العربية (`ar`)

### `intro`

- `title`: مساعدك الشخصي لملفك
- `lead`: يمكن للون أن ينظر إلى صفحتك ويوضح ما ينجح ويقترح الخطوة التالية.
- `points.PROFILE`: مراجعة مدى اكتمال ملفك الشخصي
- `points.POSTS`: الاطلاع على منشوراتك والتفاعل معها
- `points.STORIES`: عرض كيفية مشاهدة قصصك
- `points.VIDEOS`: مقارنة نتائج فيديوهاتك
- `points.AUDIENCE`: متابعة نشاط جمهورك
- `points.ADVICE`: إعداد توصيات شخصية لمحتواك
- `honest`: يعمل لون مع النصوص والصيغ والأرقام. ولا يحلل ما يظهر في صورك وفيديوهاتك.
- `off`: هذا اختياري. لا يُسمح بأي شيء حتى تختاره بنفسك، والدردشة العادية تعمل من دونه.
- `start`: اختيار الأذونات
- `later`: ليس الآن

### `consent`

- `title`: ما الذي يمكن للون قراءته؟
- `lead`: كل شيء متوقف. فعّل فقط ما تريد مشاركته. لون يقدم النصائح فقط: لا ينشر شيئًا ولا يعدّله ولا يحذفه.
- `draft`: مسودة نص: تحتاج إلى موافقة قانونية نهائية قبل الإطلاق العام.
- `outdated`: تغيرت شروط المساعد. يُرجى قراءتها مجددًا والاختيار مرة أخرى. حتى ذلك الحين لا يقرأ لون أي شيء.
- `reload`: تم تحديث الشروط. أعد تحميل الصفحة لقراءة النسخة الحالية.
- `reloadAction`: إعادة تحميل الصفحة
- `categories`: الفئات
- `all`: تحديد الكل
- `data.PROFILE`: الوصف، و«نبذة عني»، والمهنة، والاهتمامات، والهوايات، واللغات، وما إذا كانت لديك صورة شخصية وغلاف.
- `data.POSTS`: نصوص منشوراتك وصيغها؛ وعدد الإعجابات والتعليقات وعمليات الحفظ وإعادة النشر.
- `data.STORIES`: نصوص قصصك وصيغها بما فيها الأرشيف؛ وعدد المشاهدات والتفاعلات وعمليات الحفظ.
- `data.VIDEOS`: عناوين فيديوهاتك وأوصافها ومدتها؛ وعدد المشاهدات والإعجابات والتعليقات وعمليات الحفظ.
- `data.AUDIENCE`: عدد المتابعين والحسابات التي تتابعها، وإجمالي يومي ابتداءً من يوم السماح. أعداد فقط، من دون أسماء أبدًا.
- `data.RESTRICTED_CONTENT`: قراءة المنشورات والقصص والفيديوهات التي لا يراها إلا المتابعون أو أعضاء VIP أو الأصدقاء أو الأصدقاء المقربون أيضًا.
- `restrictedTitle`: إذن منفصل
- `onlyMe`: لا يُقرأ محتوى «أنا فقط» أبدًا. ومن دون هذا الإذن يُحسب المحتوى العام فقط. تظهر القصص للمتابعين افتراضيًا، لذلك قد ينقص بعضها.
- `restrictedNeeds`: اسمح أولًا بالمنشورات أو القصص أو الفيديوهات.
- `neverTitle`: ما لا يصل إليه لون أبدًا
- `neverBody`: هذه القيود مدمجة في الخادم. ولا يمكن لأحد إيقافها.
- `aiTitle`: تقارير الذكاء الاصطناعي و OpenAI
- `aiBody`: فقط عندما تبدأ تقريرًا بنفسك، تُرسل النصوص والأرقام التي سمحت بها إلى OpenAI، وهو مزود خارجي للذكاء الاصطناعي.
- `aiNotAnonymous`: تُزال العناوين والروابط وأرقام الهواتف والبيانات المشابهة من النصوص حيثما يتعرف عليها الخادم. هذا ليس إخفاءً كاملًا للهوية: قد تبقى أسماء وأماكن وقصص في نصوصك. وقد تحتفظ OpenAI بالبيانات المستلمة لفترة وفق شروطها الخاصة.
- `aiMedia`: لا تُرسل الصور وملفات الفيديو نفسها ولا تُحلل.
- `withdrawTitle`: يمكنك تغيير رأيك
- `withdrawBody`: يمكنك سحب إذن واحد أو جميع الأذونات في أي وقت. تُحذف من LUNMEYO التقارير وسجل المتابعين المبنية عليها. أما البيانات التي أُرسلت بالفعل إلى OpenAI فلا يمكن حذفها من هنا.
- `record`: يُحفظ سجل بالأذونات التي منحتها وتاريخها حتى حذف حسابك.
- `submit`: السماح بالمحدد
- `chooseOne`: اختر فئة واحدة على الأقل

### `never`

- `MESSENGER`: الرسائل الخاصة في Messenger
- `GROUP_CHATS`: المحادثات الجماعية
- `MESSAGE_ATTACHMENTS`: مرفقات الرسائل
- `VOICE_MESSAGES`: الرسائل الصوتية
- `CALLS`: سجل المكالمات
- `WALLET`: المحفظة
- `PAYMENTS`: المدفوعات والمعاملات
- `BANK_DETAILS`: البيانات المصرفية
- `BALANCE_AND_INCOME`: الرصيد والأرباح
- `PASSWORDS`: كلمات المرور
- `SESSIONS_AND_TOKENS`: الجلسات والرموز المميزة
- `API_KEYS`: مفاتيح الوصول وغيرها من بيانات الاعتماد السرية
- `CONTACT_DETAILS`: بريدك الإلكتروني ورقم هاتفك
- `OTHER_USERS_PRIVATE_DATA`: البيانات الخاصة بالمستخدمين الآخرين
- `ONLY_ME_CONTENT`: المحتوى الذي تراه أنت فقط

### `withdraw`

- `scopeTitle`: سحب الوصول: {{name}}؟
- `restrictedTitle`: سحب الوصول إلى المحتوى محدود الوصول؟
- `allTitle`: سحب جميع الأذونات؟
- `scopeDeleted`: ستُحذف جميع التقارير التي استخدمت هذه الفئة وسجلها المجموع. لا يمكن التراجع عن ذلك.
- `restrictedDeleted`: ستُحذف جميع التقارير التي أُعدت بهذا المحتوى. لا يمكن التراجع عن ذلك.
- `allDeleted`: ستُحذف جميع التقارير والسجل المجموع وسيتوقف المساعد. لا يمكن التراجع عن ذلك.
- `chatStays`: تبقى دردشتك العادية مع لون.
- `provider`: لا يمكن من هنا حذف البيانات التي أُرسلت بالفعل إلى OpenAI.
- `confirm`: سحب

### `scopes`

- `PROFILE`: الملف الشخصي
- `POSTS`: المنشورات
- `STORIES`: القصص
- `VIDEOS`: الفيديوهات
- `AUDIENCE`: الجمهور
- `RESTRICTED_CONTENT`: المحتوى محدود الوصول
