# 1-bosqich — Mavjud loyihani o'rganish

Sana: 2026-12-17
Holat: tugadi, 2-bosqich uchun ruxsat kutilmoqda.

## Loyiha joyi
`C:\Users\User\editora-ai`

## Texnologiyalar (o'rnatilgan)
- React 19.3, React DOM 19.3
- TypeScript 6.0, Vite 8.3, ESLint 10
- Boshqa kutubxona yo'q (router, holat boshqaruvi, i18n, UI kutubxona yo'q)
- Node.js 26.13, npm 11.20

## Fayllar
| Fayl | Hajm | Vazifasi |
|---|---|---|
| src/App.tsx | ~22 KB, 740 qator | Butun ilova shu bitta faylda |
| src/App.css | ~14 KB, 967 qator | Butun dizayn shu faylda |
| src/index.css | 0.5 KB | Umumiy uslublar (App.css bilan qisman takrorlanadi) |
| src/main.tsx | — | Ilovani ishga tushirish |
| src/assets/* | — | Vite shablonidan qolgan rasmlar (ishlatilmaydi) |
| public/favicon.svg, icons.svg | — | Vite shablonidan qolgan ikonalar |
| README.md | — | Vite shablonining standart matni |

## Ishlayotgan funksiyalar (brauzerning o'zida, serversiz)
- Video va audio fayllarni tanlash (bir nechta fayl)
- Media kutubxonasi: ro'yxat, kichik ko'rinish, tanlash, o'chirish
- Tanlangan videoni ko'rish (brauzerning oddiy pleyeri)
- Ekran nisbati tanlovi (16:9, 9:16, 1:1) — faqat preview ramkasini o'zgartiradi
- Timeline: video va audio yo'lagi, kliplarni qo'shish, sudrab tartiblash, ‹ › tugmalari, o'chirish
- Prompt yozish — faqat xabar ro'yxatga qo'shiladi, AI javob bermaydi
- Telefon/planshet uchun oddiy moslashuv (ustunlar ustma-ust tushadi)

## Ishlamaydigan yoki tugallanmagan qismlar
- Eksport: tugma faqat "keyingi bosqichda ulaymiz" xabarini chiqaradi
- AI yordamchi: hech qanday AI ulanmagan
- Timeline vaqt shkalasi (00:00…00:25) — soxta, kliplarning haqiqiy davomiyligi hisoblanmaydi
- Kliplarni kesish, playhead, play/pause, zoom yo'q
- "Taklif" kartalari bosilmaydi
- "AI Movie Narrator" va ElevenLabs havolasi — texnik topshiriqda yo'q funksiya
- Saqlash yo'q: sahifa yangilansa hammasi yo'qoladi
- Fayl hajmi va format tekshiruvi yo'q; mos kelmagan fayl indamay tashlab yuboriladi
- Sudrab tashlash faqat timeline ichida; fayllarni kompyuterdan sudrab tashlash yo'q
- Menyular (Bosh sahifa, Motion Studio, Loyihalar va h.k.) yo'q
- Interfeys matnlari aralash: ko'pi inglizcha, ba'zilari o'zbekcha; tarjima tizimi yo'q
- Backend, ma'lumotlar bazasi, akkaunt yo'q

## Topilgan xatolar
1. `npm run build` xato beradi: `App.tsx` 29-qatorda `activeTab` o'zgaruvchisi e'lon qilingan, lekin ishlatilmagan. TypeScript buni xato deb hisoblaydi va tayyor versiya yig'ilmaydi. (`vite build` alohida ishga tushirilsa, yig'iladi.)
2. `npm run lint` — xuddi shu 2 ta xato.
3. Google Fonts shrifti ikki joyda yuklanadi (index.css va App.css), ranglar ham ikki faylda bir-biriga zid.
4. Shriftlar juda kichik (8–10px) — telefonda o'qish qiyin, tugmalar barmoq uchun kichik (23–31px; tavsiya 44px).
5. Yangi video yuklanganda tanlangan video bo'sh bo'lsa ham, eski holat sababli ba'zan avtomatik tanlanmasligi mumkin (kichik mantiqiy kamchilik).
6. Loyiha Git bilan kuzatilmaydi — o'zgarishlar tarixi va zaxira nusxa yo'q.

## Kompyuter va vositalar
| Vosita | Holat |
|---|---|
| Git | o'rnatilgan |
| Python 3.13 | o'rnatilgan |
| Blender 5.3 | o'rnatilgan (`C:\Program Files\Blender Foundation\Blender 5.3`), PATH'da yo'q |
| FFmpeg | **o'rnatilmagan** |
| PostgreSQL, Redis, Docker | o'rnatilmagan |
| Protsessor | Intel Celeron N4500, 1.1 GHz (2 yadro) |
| Operativ xotira | 3.8 GB |
| Videokarta | Intel UHD (o'rnatilgan, alohida GPU yo'q) |
| Bo'sh joy (C:) | ~50 GB |

Muhim: bu kompyuter Blender render va video montaj uchun juda kuchsiz. Kichik sinov (720p, qisqa, oddiy sahna) mumkin, lekin sekin bo'ladi. Haqiqiy xizmat uchun keyinchalik kuchliroq kompyuter yoki render server kerak bo'ladi.

## Mavjud fayllarni saqlash rejasi
- Avval Git'ni yoqib, hozirgi holatni birinchi saqlash nuqtasi qilib saqlash.
- `App.tsx` dagi ishlayotgan mantiq (fayl yuklash, kutubxona, timeline tartiblash) o'chirilmaydi — yangi modullarga ko'chiriladi.
- `App.css` dagi rang va uslublar dizayn tizimining asosiga aylantiriladi.
- Vite shablonidan qolgan ishlatilmaydigan rasmlar keyinroq, tekshirilgandan so'ng olib tashlanadi.

## Taklif qilingan papka tuzilishi
```
editora-ai/
  docs/                      bosqich hisobotlari
  src/                       frontend (React)
    app/                     ilova asosi, menyu, sahifalar yo'nalishi
    design-system/           ranglar, shriftlar, Button, Input, Card, Modal, Toast...
    i18n/                    uz.json, en.json
    layouts/                 kompyuter va telefon joylashuvi
    features/
      home/
      video-editor/          media, preview, timeline, prompt, eksport
      motion-studio/
      projects/
      templates/
      billing/
      settings/
      account/
    lib/                     yordamchi funksiyalar (fayl tekshiruvi va h.k.)
    services/                backend bilan aloqa (keyinroq)
  backend/                   Python + FastAPI (7-bosqich)
  workers/
    ffmpeg/                  video ishlov berish (6-bosqich)
    blender/                 Blender skriptlari va render (5, 9-bosqich)
```

## 2-bosqichda o'zgaradigan fayllar
- O'zgaradi: `src/App.tsx` (bo'laklarga ajratiladi), `src/App.css`, `src/index.css`, `index.html` (sarlavha, til)
- Yangi: `src/design-system/*`, `src/i18n/*`, `src/layouts/*`, `src/app/*`
- Tuzatiladi: build xatosi (`activeTab`)
- Yangi kutubxona o'rnatish rejalashtirilmagan.
