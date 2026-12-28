# Arnold Sitcom

Приватна незалежна копія Arnold HQ v25 (`3e3edf4ca9e91fc5ae38e2176cbc8bfa6bf601ea`). Історичний візуальний код, персонажі та 3D-ресурси збережені. Ідентифікатор оригінального Site та його production bindings навмисно не перенесені. База й секрети не копіювалися.

## Текстовий прототип

`NVIDIA_API_KEY` або `OPENROUTER_API_KEY` встановлюється лише у серверному середовищі. Для OpenRouter дозволені тільки `:free` / `openrouter/free` моделі. Без автоматичної ротації ключів. Провайдер вибирається вручну.

```sh
npm run test:sitcom
npm run sitcom:text -- --models
npm run sitcom:text -- nvidia "Нестор забув ключі від інкубатора"
```

Серверний HTTP endpoint `POST /api/scene` підготовлений для Vercel. Потрібен окремий `SITCOM_ACCESS_TOKEN`; запит `Authorization: Bearer <access-token>` і JSON `{"provider":"nvidia","topic":"..."}`. Ключі моделей ніколи не передаються клієнтам. Поки що це тестова генерація текстової сцени, без автономного 24/7 планувальника, TTS, БД чи деплою. Оригінальний штаб не змінено.
