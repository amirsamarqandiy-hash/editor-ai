# 2-bosqich — Dizayn tizimi

Sana: 2026-12-17
Git branch: `bosqich-2/dizayn-tizimi`
Holat: tugadi, 3-bosqich uchun ruxsat kutilmoqda.

## Bajarilgan ishlar
- Git yoqildi, 1-bosqichdagi holat birinchi saqlash nuqtasi sifatida saqlandi (`main` branch).
- Yagona dizayn tokenlari: grafit fon, binafsha→cyan aksent, holat ranglari, shriftlar, masofalar, burchaklar, soyalar, animatsiya vaqtlari.
- 13 ta umumiy komponent (tashqi kutubxonasiz).
- O'zbek va ingliz tili tizimi. Til tanlovi qurilmada eslab qolinadi.
- Uch xil joylashuv: kompyuter (to'liq chap menyu), planshet (ixcham ikonali menyu), telefon (yuqori panel, pastki menyu va "Yana" varag'i).
- 8 ta asosiy bo'lim menyusi va "Dizayn tizimi" namunalar sahifasi.
- Video Editor yangi tizimga ko'chirildi, eski mantiq saqlandi.
- 1-bosqichda topilgan build xatosi tuzatildi.

## Komponentlar (`src/design-system/`)
| Komponent | Vazifasi |
|---|---|
| Button, IconButton | 4 xil ko'rinish (asosiy, ikkinchi darajali, shaffof, xavfli), 3 o'lcham, yuklanish holati |
| Input, Textarea, Select | Yorliq, yordamchi matn, xato xabari bilan |
| Card, CardHeader | Kontent bloklari |
| Badge | Holat belgilari |
| Switch | Yoqish/o'chirish |
| Modal | Kompyuterda markazda, telefonda pastdan chiqadigan varaq. Escape, fokus nazorati |
| Menu | Ochiladigan menyu, klaviatura bilan boshqariladi |
| Toast (ToastProvider, useToast) | Bildirishnomalar |
| Spinner, LoadingState, Skeleton | Yuklanish holatlari |
| EmptyState, ErrorState, Notice | Bo'sh holat, xatolik oynasi, ogohlantirish bloki |
| Icon | 30 ta o'zimizning SVG ikona |
| Logo | EDITORA AI belgisi |

## Yaratilgan fayllar
- `src/styles/tokens.css`, `src/styles/base.css`
- `src/design-system/*` (komponentlar va `components.css`)
- `src/i18n/uz.ts`, `en.ts`, `i18n-context.ts`, `I18nProvider.tsx`
- `src/app/AppShell.tsx`, `shell.css`, `routes.ts`, `useRoute.ts`, `Page.tsx`
- `src/pages/HomePage.tsx`, `ComingSoonPage.tsx`, `SettingsPage.tsx`, `DesignSystemPage.tsx`, `pages.css`
- `src/features/video-editor/VideoEditorPage.tsx`, `video-editor.css`
- `.claude/launch.json` (ilovani sinov uchun ishga tushirish sozlamasi)

## O'zgartirilgan / o'chirilgan fayllar
- `src/App.tsx` — endi faqat ilovani yig'adi. Video Editor mantig'i `features/video-editor` ga ko'chdi.
- `src/main.tsx`, `index.html` (til `uz`, sarlavha, telefon uchun sozlamalar), `public/favicon.svg` (yangi belgi)
- O'chirildi: `src/App.css`, `src/index.css` — yangi dizayn tizimiga almashtirildi.

## Video Editor'dagi o'zgarishlar
- `window.confirm` / `alert` o'rniga dizayn tizimidagi Modal va bildirishnomalar.
- Mos kelmagan fayl yuklansa, endi ogohlantirish chiqadi (avval indamay tashlab yuborilardi).
- Soxta vaqt shkalasi (00:00…00:25) olib tashlandi — u haqiqiy davomiylikni ko'rsatmasdi.
- AI paneliga "AI hali ulanmagan" ogohlantirishi qo'shildi.
- Eksport tugmasi endi "6-bosqichda ulanadi" deb ochiq aytadi.
- Taklif tugmalari bosilganda matn maydoniga tushadi.
- Telefonda tartib: ko'rish → media → timeline → AI.

## Egasining fikridan keyingi tuzatishlar
- "AI Movie Narrator" va ElevenLabs havolasi butunlay olib tashlandi (egasining qarori).
- Alohida "Audio qo'shish" tugmalari qo'shildi:
  - media kutubxonasida (bo'sh holatda va pastda) — faqat audio faylni qabul qiladi;
  - timeline'ning audio yo'lagida — tanlangan audio kutubxonaga va darhol timeline'ga qo'shiladi.
- Sinov: audio fayl va video fayl birga tanlandi → audio qabul qilinib timeline'ga tushdi, video "faqat audio" ogohlantirishi bilan rad etildi.

## Testlar
- `npm run build` — muvaffaqiyatli (xatosiz).
- `npm run lint` — xatosiz.
- Brauzer konsolida xato yo'q.
- Brauzerda qo'lda sinaldi: 1440px, 1280px, 800px (planshet), 375px (telefon).
- Video Editor: 2 ta haqiqiy video + 1 ta matn fayli yuklandi → 2 tasi qabul qilindi, matn fayli rad etildi va ogohlantirish chiqdi. Timeline'ga qo'shish, surish, o'chirish oynasi orqali faylni o'chirish ishladi.
- Tilni almashtirish (o'zbekcha ↔ inglizcha) va telefondagi "Yana" varag'i ishladi.

## Cheklovlar
- Haqiqiy iPhone yoki Android telefonda sinalmadi, faqat brauzerdagi telefon o'lchamida.
- Shrift: Inter qurilmada o'rnatilgan bo'lsa ishlatiladi, bo'lmasa tizim shrifti (Segoe UI, San Francisco, Roboto). Tashqi Google Fonts olib tashlandi: ilova internetsiz ham bir xil ishlaydi va foydalanuvchi ma'lumoti Google'ga ketmaydi.
- Motion Studio, Loyihalar, Shablonlar, Obuna, Akkaunt — hozircha qaysi bosqichda qurilishini ochiq aytadigan sahifalar.
- Vite shablonidan qolgan `src/assets/*` va `public/icons.svg` ishlatilmaydi, hali o'chirilmadi.

## 3-bosqichda o'zgaradigan fayllar
- `src/features/video-editor/*` — bo'laklarga ajratiladi: yuklash oynasi, media kutubxonasi, preview, timeline, eksport sozlamalari, telefon interfeysi.
- `src/i18n/uz.ts`, `en.ts` — yangi matnlar.
- Kerak bo'lsa, `src/design-system` ga yangi umumiy komponent (masalan, progress bar).
