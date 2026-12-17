# 4-bosqich — 3D Motion Studio interfeysi

Sana: 2026-12-17
Git branch: `bosqich-4/motion-studio` (`bosqich-3/video-editor` ustidan)
Holat: tugadi va gitga saqlandi, 5-bosqich uchun ruxsat kutilmoqda.

## 1. Bosqich
4-bosqich: 3D Motion Studio interfeysi.

## 2. Bajarilgan ishlar
3D Motion Studio sahifasi qurildi: reklama, logo va mahsulot animatsiyalari uchun ish joyi.

- **3 ta shablon:**
  - **Logo ochilishi** — logo aylanib chiqadi, keyin nom va shior paydo bo'ladi.
  - **Mahsulot aylanishi** — mahsulot tagkursida aylanadi, yonida chegirma belgisi (masalan, -30%).
  - **Matnli reklama** — so'zlar birma-bir chiqadi, rangli bloklar bilan (Reels/Stories uchun).
- **Matn:** sarlavha va qo'shimcha matn (belgilar soni cheklangan).
- **Rasmlar:** logo va mahsulot suratini yuklash (PNG, JPG, WebP, SVG; 10 MB gacha). Rasm haqiqatan o'qiladi: nomi, o'lchami va hajmi ko'rsatiladi. Noto'g'ri yoki buzilgan fayl rad etiladi va sababi aytiladi.
- **Ranglar:** 4 ta tayyor to'plam (Olcha, Oltin, Okean, Tabiiy) va 4 ta rangni (fon, asosiy, urg'u, matn) qo'lda tanlash.
- **Harakat:** material (mat, yaltiroq, metall), kamera (turg'un, yaqinlashish, aylanish), ekran nisbati (16:9, 9:16, 1:1), davomiylik (3–15 soniya).
- **Ko'rinish oynasi:** animatsiya brauzerda haqiqiy vaqtda chiziladi; Play/Pause, boshiga qaytish, vaqt chizig'i. Ustida "Taxminiy ko'rinish" belgisi va izoh bor: bu Blender render emas.
- **Shablon rasmlari:** oldindan tayyorlangan rasm emas — tanlangan ranglar bilan shu yerda chiziladi.
- **Render oynasi:** sifat (720p, 1080p, 4K), kadr tezligi (24/30/60), render turi (tez — Eevee, yuqori sifat — Cycles). Chiqish o'lchami va kadrlar soni hisoblanadi (masalan 1080×1080, 240 kadr). "Renderni boshlash" tugmasi o'chiq, sababi ochiq yozilgan.
- **AI yordamchi:** topshiriq yozish mumkin, lekin "AI hali ulanmagan (10-bosqich)" deb ochiq javob beradi. Video Editor bilan umumiy panel.
- **Telefon:** yuqorida ko'rinish, pastda Shablon / Sozlash / AI bo'limlari.
- **Bosh sahifa holati yangilandi:** Motion Studio interfeysi "Qisman", Blender render "5-bosqich".

## 3. Yaratilgan fayllar
```
src/features/motion-studio/
  MotionStudioPage.tsx          sahifa
  motion-studio.css             ko'rinish (kompyuter va telefon)
  types.ts                      ma'lumot turlari
  templates.ts                  shablonlar, rang to'plamlari
  preview/drawFrame.ts          brauzerdagi taxminiy animatsiya
  assets/useImageAssets.ts      logo va mahsulot rasmini yuklash
  components/TemplatePicker.tsx
  components/SettingsPanel.tsx
  components/MotionPreview.tsx
  components/RenderDialog.tsx
docs/04-bosqich-motion-studio-interfeysi.md
```

## 4. O'zgartirilgan fayllar
- `src/App.tsx` — 3D Motion Studio menyusi yangi sahifani ochadi.
- `src/features/video-editor/components/AiPanel.tsx` — ikkala bo'lim uchun umumiy qilindi.
- `src/pages/HomePage.tsx` — holat ro'yxati.
- `src/i18n/uz.ts`, `src/i18n/en.ts` — yangi matnlar (o'zbek va ingliz).

## 5. Testlar
| Sinov | Natija |
|---|---|
| Ijro | Vaqt haqiqatan yuradi, oxirida boshidan qayta boshlanadi |
| Logo yuklash (PNG 200×200) | "mening-logom.png · 200×200 · 7.6 KB", ko'rinishda chiqdi |
| PDF fayl | Rad etildi: "Bu format qabul qilinmaydi" |
| Buzilgan PNG | Rad etildi: "Rasmni o'qib bo'lmadi", avvalgi logo saqlandi |
| Sarlavhani o'zgartirib, shablonni almashtirish | Yozilgan matn saqlandi, namuna matn almashdi |
| Mahsulot shabloni | 1:1 nisbat, aylanish kamerasi, -30% belgisi |
| Render oynasi | 1080×1080, 240 kadr (8 s); boshlash tugmasi o'chiq |
| Telefon (375px) | Bo'limlar va sozlamalar to'g'ri joylashgan |
| Video Editor AI paneli | Avvalgidek ishlaydi |
| `npm run build`, `npm run lint` | Xatosiz |

## 6. Nima ishlayapti
Shablon tanlash, matn, rasm yuklash, ranglar, material/kamera/nisbat/davomiylik, taxminiy animatsiya ijrosi, render sozlamalari, telefon ko'rinishi, ikki til.

## 7. Hali ishlamaydigan qismlar
- **Haqiqiy 3D render (Blender)** — yo'q. Birinchi haqiqiy sinov 5-bosqichda, ilovaga ulash 9-bosqichda.
- **AI orqali animatsiya yaratish** — 10-bosqich.
- **Loyihani saqlash** — 7-bosqich (sahifa yangilansa sozlamalar yo'qoladi).
- **Shablonlar soni** — hozircha 3 ta.

## 8. Xatolar va cheklovlar
- Brauzerdagi ko'rinish 2D chizma bilan 3D'ga o'xshatilgan. Haqiqiy yorug'lik, soya va material Blender'da boshqacha, ancha chiroyliroq chiqadi. Buni sahifada ochiq yozdik.
- Kuchsiz kompyuter uchun ko'rinish o'lchami cheklangan (uzun tomoni 640 piksel).
- "Yuqori sifat (Cycles)" render sizning kompyuteringizda (Celeron, 4 GB RAM, alohida videokarta yo'q) juda sekin bo'ladi. Buni 5-bosqichda haqiqiy sinov bilan o'lchaymiz.
- Haqiqiy telefonda sinalmadi, faqat brauzerdagi telefon o'lchamida.

## 9. Sizdan nima kerak
- 3D Studio sahifasini ochib sinab ko'ring: shablon tanlang, logongizni yuklang, ranglarni o'zgartiring, Play bosing.
- Gitga saqlashni xohlasangiz, ayting.
- 5-bosqich uchun ruxsat bering.

## 10. Keyingi bosqich (5): Blender haqiqiy sinov
- Kompyuteringizdagi Blender 5.3 bilan ilova orqali birinchi haqiqiy render.
- Nazorat qilinadigan Python skript: foydalanuvchi matni buyruq sifatida bajarilmaydi.
- Oddiy logo animatsiyasini Eevee bilan render qilib, vaqtini o'lchash.
- Haqiqiy progress (qaysi kadr tayyor bo'lgani) — soxta foiz emas.
