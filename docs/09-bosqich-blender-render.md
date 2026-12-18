# 9-bosqich — Blender 3D render ilova ichida

Sana: 2026-12-18
Git branch: `bosqich-9/blender-render`
Holat: tugadi (commit qilinmagan), 10-bosqich uchun ruxsat kutilmoqda.

## 1. Bosqich
9-bosqich: 3D Motion Studio'dagi "Render" tugmasini haqiqiy Blender'ga ulash va uchala shablonning 3D sahnasini yaratish.

## 2. Bajarilgan ishlar
- **Render xizmati** (`server/renderApi.ts`, manzil `/api/render`): sozlamalarni va rasmlarni qabul qiladi, Blender'ni ishga tushiradi, tayyor kadrlar sonini (haqiqiy progress) beradi, natija MP4 ni qaytaradi. Bir vaqtda bitta render, 60 daqiqalik chegara, bekor qilinsa Blender to'xtaydi va vaqtinchalik fayllar o'chadi. Blender 5.3 avtomatik topiladi (kerak bo'lsa `BLENDER_PATH`).
- **Render oynasi** (`RenderDialog`): sifat, kadr tezligi, chiqish o'lchami; jarayon ko'rsatkichi ("Render: 27/72 kadr"), qolgan vaqt bahosi (taxminiy deb yozilgan), "Renderni bekor qilish", tayyor bo'lganda yuklab olish tugmasi. Yangi o'lcham: **360p** (sinash uchun).
- **Uchta 3D shablon** (`tools/blender/render_scene.py`, avval `render_logo.py`):
  - Logo ochilishi: aylanib chiqadigan kartochka (mat/yaltiroq/metall), logo yoki bosh harflar, sarlavha, shior.
  - Mahsulot aylanishi: mahsulot rasmi rangli doira oldida to'liq aylanadi (orqa tomonida ham rasm to'g'ri), pastda sarlavha va shior, tepada ixtiyoriy logo.
  - Matnli reklama: katta sarlavha, chiziq va shior birma-bir chiqadi, ixtiyoriy logo.
- **Kamera harakati** (harakatsiz / yaqinlashish / aylanish) endi haqiqiy renderga ta'sir qiladi.
- Render ketayotganda sahifadan chiqmoqchi bo'lsangiz ogohlantiradi (chiqsangiz render to'xtaydi).
- Shablon tavsiflari haqiqiy sahnaga moslab to'g'rilandi (avval "chegirma belgisi", "rangli bloklar" deyilgan edi, ular yo'q).

## 3. Yaratilgan fayllar
`server/renderApi.ts`, `src/features/motion-studio/render/useBlenderRender.ts`, `docs/09-bosqich-blender-render.md`.

## 4. O'zgartirilgan fayllar
`vite.config.ts` (yangi xizmat), `tools/blender/render_scene.py` (yangi nom, 3 shablon, kamera, 4K), `tools/blender/render.mjs`, `RenderDialog.tsx`, `MotionStudioPage.tsx`, `motion-studio/types.ts` (360p), `uz.ts`, `en.ts`, `HomePage.tsx`, `SettingsPage.tsx` (versiya 0.9.0).

## 5. Testlar
| Sinov | Natija |
|---|---|
| Uch shablonning bitta kadri (Blender, 360p) | Uchalasi chiqdi, rasm va matn to'g'ri joyda |
| Ilova orqali to'liq render: matnli reklama, 360×640, 24 fps, 3 s | **Tayyor**: 72 kadr, H.264, 3.000 s, 56 KB; ffprobe tasdiqladi, kadrdagi matn sozlamalarga mos |
| Haqiqiy progress | Ko'rsatkich 2/72 dan 72/72 gacha kadrlar bo'yicha o'sdi |
| Render o'rtasida bekor qilish | Blender jarayoni to'xtadi, ish o'chdi |
| Render ketayotganda ikkinchisini boshlash | Rad etildi ("busy") |
| Xavfsizlik | Tashqi sayt, maxsus sarlavhasiz so'rov: 403. Noma'lum shablon, boshqaruv belgisi, davomiylik 9999, noma'lum o'lcham, noto'g'ri rang, rasm o'rniga matn fayli: 400. Mahsulotsiz mahsulot shabloni: 400 |
| `tsc`, `eslint`, `vite build` | Toza |

Vaqt (shu kompyuterda): Blender birinchi kadrni ~1.5–2 daqiqada tayyorlaydi, keyin 360p da har kadr ~3.5 s. 3 s (72 kadr) video jami ~6 daqiqa.

## 6. Nima ishlayapti
Motion Studio'da shablon tanlab, sozlab, "Render" → "Renderni boshlash" bosilsa, haqiqiy 3D MP4 chiqadi va yuklab olinadi.

## 7. Hali ishlamaydigan qismlar
- **Yuqori sifat (Cycles)** ulanmagan: tanlansa, tugma o'chiq va sababi yozilgan.
- Render videosida **ovoz yo'q**; uni Video Editor'ga avtomatik qo'shish hali yo'q (yuklab olib, qo'lda qo'shiladi).
- Brauzerdagi ko'rinish hali taxminiy chizma; 3D natija undan farq qiladi (shunday deb yozilgan).

## 8. Xatolar va cheklovlar
- Faqat **360p** to'liq sinaldi. **720p, 1080p, 4K** va mahsulot shabloni to'liq video sifatida **sinalmadi**: ular ancha sekin va bu kompyuter uchun juda og'ir. Mahsulot shabloni faqat bitta kadr sifatida tekshirildi.
- Render tugamaguncha sahifa ochiq turishi kerak; yopsangiz yoki chiqsangiz render to'xtaydi (ogohlantiriladi).
- Render faqat Blender o'rnatilgan kompyuterda ishlaydi. **Telefon, planshet, Mac va Android'da sinalmagan**; ularda render kuchli kompyuter yoki render server talab qiladi (bu keyinchalik, ruxsatingiz bilan).
- Qolgan vaqt bahosi taxminiy.
- Logo/mahsulot rasmlari render oldidan PNG ga aylantirilib 1024 pikselgacha kichraytiriladi.

## 9. Sizdan nima kerak
- Ilovada Motion Studio → Render → 360p bilan o'zingizning logongizni sinab ko'ring.
- 10-bosqich uchun ruxsat bering.

## 10. Keyingi bosqich (10)
3D Motion Studio uchun AI: topshiriqdan shablon va sozlamalarni tanlash (pullik AI ulanmaydi, ruxsatsiz).
