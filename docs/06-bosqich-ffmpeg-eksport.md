# 6-bosqich — FFmpeg bilan haqiqiy eksport

Sana: 2026-12-17
Git branch: `bosqich-6/ffmpeg-eksport`
Holat: tugadi, 7-bosqich uchun ruxsat kutilmoqda.

## 1. Bosqich
6-bosqich: FFmpeg (haqiqiy video eksport va subtitr).

## 2. Bajarilgan ishlar
- FFmpeg 9.0.2 o'rnatildi: `C:\Users\User\ffmpeg` (bepul, GPL-3.0; nazorat summasi tekshirilgan). `winget` orqali o'rnatish qotib qolgani uchun rasmiy fayl to'g'ridan-to'g'ri yuklandi.
- Shu kompyuterda ishlaydigan eksport xizmati: kliplarni kesish va birlashtirish, o'lchamga moslash, ovoz balandligi, musiqa, MP4 (H.264 + AAC).
- "Eksport" tugmasi ulandi: FFmpeg'dan olingan haqiqiy foiz, bekor qilish, yuklab olish.
- Subtitr: standart holatda o'chiq; yoqilsa qo'lda yoziladi, timeline va preview'da ko'rinadi, videoga yozib chiqariladi, SRT sifatida yuklab olinadi.
- Xavfsizlik: faqat localhost va shu sahifadan so'rov; foydalanuvchi matni buyruqqa tushmaydi; shubhali fayllar rad etiladi; bir vaqtda bitta render.

## 3. Yaratilgan fayllar
- `server/exportApi.ts`
- `src/features/video-editor/export/useExport.ts`, `srt.ts`
- `src/features/video-editor/components/SubtitlePanel.tsx`
- `docs/06-bosqich-ffmpeg-eksport.md`

## 4. O'zgartirilgan fayllar
- `vite.config.ts`, `tsconfig.node.json`
- `VideoEditorPage.tsx`, `ExportDialog.tsx`, `PreviewPlayer.tsx`, `Timeline.tsx`, `types.ts`, `video-editor.css`
- `src/i18n/uz.ts`, `en.ts`, `HomePage.tsx`, `SettingsPage.tsx` (versiya 0.6.0)

## 5. Testlar
| Sinov | Natija |
|---|---|
| 2 video (biri vertikal, ovozsiz) + musiqa + subtitr, 720p, 6 s | Tayyor, ~35 s; kadrlar va ovoz tekshirildi |
| Subtitrda o‘zbek harflari va maxsus belgilar | Matn bo'lib chiqdi, buyruq sifatida ishlamadi |
| Ilovaning o'zida: yuklash → timeline → subtitr → 1080p eksport | Tayyor, MP4 yuklab olindi |
| Media bo'lmagan "soxta" mp4 | Rad etildi |
| Boshqa sayt manzili, maxsus sarlavhasiz so'rov | 403 |
| Render paytida ikkinchi render; bekor qilish | "Band"; FFmpeg to'xtadi, vaqtinchalik fayllar o'chdi |
| `tsc`, `lint` | Xatosiz |

Topilgan va tuzatilgan xato: foiz ba'zan orqaga qaytardi.
Sinalmagan: telefonda olingan haqiqiy video, MOV/MKV/WebM, 4K, uzun video, SRT tugmasi.

## 6. Nima ishlayapti
Kompyuterda `npm run dev` bilan ochilgan ilovada video va musiqadan haqiqiy MP4 yaratish.

## 7. Hali ishlamaydigan qismlar
- Telefondan yoki internetdagi saytdan eksport (server kerak — 7-bosqich va keyin).
- Subtitrni avtomatik tanish va AI montaj (8-bosqich).
- O'tish effektlari, filtrlar.
- Loyiha saqlanmaydi (7-bosqich).

## 8. Xatolar va cheklovlar
- Kuchsiz kompyuter: 4K va uzun videolar juda sekin bo'lishi yoki xotira yetmasligi mumkin. 720p tavsiya etiladi.
- Preview'dagi subtitr ko'rinishi yakuniy videodagidan biroz farq qiladi.
- Ilovani tarqatishda FFmpeg'ning GPL litsenziyasi shartlarini ko'rib chiqish kerak.

## 9. Sizdan nima kerak
- Ilovada o'zingizning videongizni eksport qilib ko'ring.
- 7-bosqich uchun ruxsat bering.

## 10. Keyingi bosqich (7): Backend va loyihalar
Loyihalarni saqlash, qayta ochish, "Loyihalarim" sahifasi.

## Qo'shimcha (foydalanuvchi so'rovi bilan)
- Yuklangan video tekshiruvdan o'tishi bilan timeline'ga o'zi tushadi.
- 3 ta audio yo'lagi; har birining boshida "+" tugmasi. Eski "Audio qo'shish" tugmalari olib tashlandi.
- "+" orqali video ham tanlanadi: faqat ovozi qo'shiladi. Ovozsiz video rad etiladi.
- Sinov: 1 video + 2 audio yo'lagi (videoning ovozi va MP3), preview'da birga o'ynadi, 1080p MP4 eksport qilindi.
- Cheklov: har bir audio yo'lagida ovoz yo'lakning boshidan boshlanadi; ixtiyoriy soniyaga surib qo'yib bo'lmaydi.
- Telefondagi galereya oynasi haqiqiy telefonda sinalmagan.
