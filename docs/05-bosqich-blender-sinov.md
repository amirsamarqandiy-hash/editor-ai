# 5-bosqich — Blender haqiqiy sinovi

Sana: 2026-12-17
Git branch: `bosqich-5/blender-sinov` (`bosqich-4/motion-studio` ustidan)
Holat: tugadi va gitga saqlandi, 6-bosqich uchun ruxsat kutilmoqda.

## 1. Bosqich
5-bosqich: Blender haqiqiy sinovi.

## 2. Bajarilgan ishlar
- Kompyuterdagi Blender 5.3 tekshirildi va birinchi haqiqiy 3D render qilindi (Eevee).
- "Logo ochilishi" sahnasi uchun nazorat qilinadigan Python skript yozildi: 3D kartochka, material (mat/yaltiroq/metall), yorug'lik, kamera, matn animatsiyasi, ixtiyoriy logo rasmi.
- Renderni ishga tushiruvchi yordamchi: haqiqiy kadr-kadr progress, 60 daqiqalik chegara, natija faylini tekshirish (fayl bo'lmasa "tayyor" demaydi).
- Xavfsizlik: matn faqat ma'lumot sifatida ishlatiladi; noma'lum maydonlar, fayl yo'llari, noto'g'ri rang va davomiylik rad etiladi; chiqish joyini sozlama fayli boshqara olmaydi; Blender avtomatik skriptlarsiz va internetsiz ishga tushadi.

Bu sinov ilova tugmasiga ulanmagan — buyruq qatoridan ishlaydi. Ilovaga ulash 9-bosqichda (server 7-bosqichda kerak bo'ladi).
4-bosqich hisobotida "ilova orqali" deb yozilgan edi; aslida ulash 9-bosqich ishi.

## 3. Yaratilgan fayllar
- `tools/blender/render_scene.py` (9-bosqichda `render_logo.py` dan qayta nomlandi)
- `tools/blender/render.mjs`
- `tools/blender/namuna-logo.json`
- `docs/05-bosqich-blender-sinov.md`

## 4. O'zgartirilgan fayllar
- `.gitignore` (`renders` papkasi gitga kirmaydi)
- `src/i18n/uz.ts`, `en.ts` (render oynasi matni), `src/pages/HomePage.tsx`, `SettingsPage.tsx` (versiya 0.5.0)

## 5. Testlar
| Sinov | Natija |
|---|---|
| Bitta kadr, 640×360 | Tayyor, 129 s (birinchi ishga tushirish) |
| 3 s video, 640×360, 24 fps, 72 kadr | Tayyor, 87 KB MP4, jami 546 s (~9 daqiqa) |
| Video brauzerda | 3.0 s, 640×360, animatsiya to'g'ri |
| Noma'lum maydon, `../` yo'li, uzun matn, noto'g'ri rang, davomiylik 9999, buzuq JSON | Hammasi rad etildi |
| Buyruqqa o'xshash matn | Oddiy yozuv bo'lib chiqdi |
| Logo rasmi, 9:16 | Ishladi |
| `npm run build`, `lint` | Xatosiz |

Topilgan xato: vertikal kadrda uzun yozuv chetga taqalardi — tuzatildi.

## 6. Nima ishlayapti
Buyruq qatoridan Blender bilan PNG kadr va MP4 video render.

```
node tools/blender/render.mjs tools/blender/namuna-logo.json
```
Natija `renders/` papkasida.

## 7. Hali ishlamaydigan qismlar
- Ilovadagi "Render" tugmasi (9-bosqich).
- Mahsulot va matnli reklama shablonlarining Blender sahnalari (9-bosqich).
- Render videosida ovoz yo'q.

## 8. Xatolar va cheklovlar
- Kompyuter kuchsiz: sinov paytida bo'sh xotira atigi 515 MB edi (diskda 51 GB).
- Birinchi kadr 2–3 daqiqa tayyorlanadi, keyin 360p da har kadr ~5 soniya. 5 soniyalik 360p video taxminan 13 daqiqa.
- 720p va 1080p o'lchanmagan; ancha sekinroq bo'ladi. Cycles sinalmagan.
- Xulosa: bu kompyuter faqat qoralama uchun; sifatli render uchun kuchliroq kompyuter yoki render server kerak (pullik bo'lishi mumkin, ruxsatsiz ulanmaydi).

## 9. Sizdan nima kerak
- `renders/` papkasidagi MP4 videoni ochib ko'ring, ko'rinishi yoqdimi.
- 6-bosqich uchun ruxsat bering. Unda FFmpeg o'rnatiladi (bepul) — o'rnatishdan oldin so'rayman.

## 10. Keyingi bosqich (6): FFmpeg
Video Editor'da haqiqiy MP4 eksport: kliplarni kesish va birlashtirish, musiqa qo'shish, haqiqiy progress. Subtitr yo'lagi ham shu bosqichda.
