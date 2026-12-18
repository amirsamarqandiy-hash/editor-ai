# 8-bosqich — AI montaj (lokal, bepul)

Sana: 2026-12-18
Git branch: `bosqich-8/ai-montaj`
Holat: tugadi (commit qilinmagan), 9-bosqich uchun ruxsat kutilmoqda.

## 1. Bosqich
8-bosqich: foydalanuvchi musiqa tashlab "videoni musiqaga mos qilib edit qil" deb yozadi va timeline'da haqiqiy montaj paydo bo'ladi.

## 2. Bajarilgan ishlar
- **Musiqa ritmi tahlili** (`ai/beats.ts`): musiqadan tempo (BPM) va har bir zarba vaqtini topadi. Baraban (past tovush) hi-hat'dan muhimroq hisoblanadi.
- **Video tahlili** (`ai/shots.ts`, `ai/analyze.ts`): har 0.5–1 soniyada kichik kadr olib, sahna almashuvlari va "yaxshi kadr" (harakat, aniqlik, yorug'lik) bahosini topadi.
- **Montaj rejasi** (`ai/planner.ts`): kesimlar musiqa zarbasiga qo'yiladi, har bir bo'lak uchun eng yaxshi kadr tanlanadi, bir kadr takrorlanmaydi, bo'lak sahna almashuvini kesib o'tmaydi.
- **Topshiriqni tushunish** (`ai/intent.ts`): o'zbek, rus, ingliz tilida: "musiqaga mos edit qil", "tez" / "sekin" / "kinematografik", "30 soniyalik", "ovozi qolsin", "subtitr qo'sh" / "o'chir".
- **AI panel** (`EditorAiPanel`, `useAiDirector`): chatga o'xshash, jarayon ko'rsatkichi va "To'xtatish" tugmasi. Natija timeline'ga qo'yiladi va **Ctrl+Z bilan qaytariladi**.
- Eski soxta `AiPanel` faqat 3D Studio'da qoldi, Video Editor'da endi haqiqiy panel.
- Sinov skripti: `npm run check:ai` (63 ta tekshiruv).

## 3. Muhim qaror
Pullik AI ulanmagan. Tahlil kompyuterning o'zida, qoidalar va signal hisobi bilan bajariladi; internetga hech narsa yuborilmaydi. Panel buni ochiq yozadi (belgi "Lokal tahlil"). Tilni chuqur tushunadigan AI (masalan "kuchli hissiyotli reklama") keyin, ruxsatingiz bilan ulanadi.

## 4. Sinov natijalari
- `npm run check:ai`: 63 ta o'tdi, 0 xato (90–150 BPM sun'iy musiqa, shovqinli va sekin o'zgaradigan tempo, sukunat, qisqa videolar, buyruqlar).
- `tsc`, `eslint`: toza.
- Haqiqiy brauzer: 120 BPM sun'iy musiqa + 3 ta video (sahna almashuvli) yuklandi → 120 BPM to'g'ri topildi, 8 kesim (har 2 s), 100% zarbada, sahna almashuvlari kesilmadi, videolar ovozi o'chdi. "Tez, 10 soniya" → 10 kesim, 10 s. Ctrl+Z avvalgi holatni qaytardi. Subtitr buyrug'i yoqdi va avtomatik tanish yo'qligini aytdi. Begona matnga tushunmadim deb javob berdi. Natija saqlandi va 16 s MP4 ga eksport qilindi.

## 5. Cheklovlar (halol)
- Subtitrni **avtomatik tanish yo'q** (pullik yoki og'ir xizmat, ruxsat kerak). Subtitr qo'lda yoziladi.
- Sinov faqat **sun'iy musiqa** bilan; haqiqiy qo'shiqlarda (murakkab, tempo o'zgaradigan) aniqlik pastroq bo'lishi mumkin. Ritm topilmasa, kesimlar teng oraliqda qilinadi va shu aytiladi.
- Zarbalar ~10 ms erta topiladi (sezilmaydi, kadr 33 ms).
- "Yaxshi kadr" bahosi oddiy (harakat, aniqlik, yorug'lik); yuz, mazmun tushunilmaydi.
- Tahlil tezligi: uzun (soatlab) videolar sekin; haqiqiy telefon, Mac, Android'da sinalmagan. Ko'p yuz MB li videolar sinalmagan.
- Topshiriq tushunish qoidalarga asoslangan: erkin gaplarni tushunmaydi.

## 6. Keyingi bosqich
9-bosqich: Blender 3D renderni ilova ichiga ulash. Ruxsatingizni kutaman.
