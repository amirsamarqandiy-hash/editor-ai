# 3-bosqich — Video Editor interfeysi

Sana: 2026-12-17
Git branch: `bosqich-3/video-editor` (`bosqich-2/dizayn-tizimi` ustidan)
Holat: tugadi, 4-bosqich uchun ruxsat kutilmoqda.

## Bajarilgan ishlar
Video Editor bitta katta fayldan modullarga ajratildi va haqiqiy qo'lda montaj qila oladigan holatga keltirildi.

### Video yuklash
- "Media qo'shish" oynasi: sudrab tashlash maydoni, "Video yuklash" va "Audio qo'shish" tugmalari, formatlar va hajm cheklovlari.
- Kompyuterda fayllarni muharrirning istalgan joyiga sudrab tashlash mumkin.
- Formatlar: video — MP4, MOV, WebM, MKV, M4V (2 GB gacha); audio — MP3, WAV, M4A, AAC, OGG, OPUS, FLAC (300 MB gacha).
- Har bir fayl haqiqatan ochib tekshiriladi: davomiylik, o'lcham (masalan 1920×1080), hajm, kichik rasm.
- Tekshiruv paytida "Tekshirilmoqda…" holati va bekor qilish tugmasi.
- Brauzer o'qiy olmagan fayl "tayyor" deb ko'rsatilmaydi — sababi bilan xato holatida qoladi.
- Noto'g'ri fayl rad etiladi va sababi aytiladi.
- Fayllar navbat bilan (bittadan) tekshiriladi — kuchsiz kompyuterni to'ldirib qo'ymaslik uchun.

### Ko'rish (preview)
- Timeline haqiqatan ijro etiladi: kliplar ketma-ket, kesilgan joylari bilan, ovoz balandligi bilan, video va musiqa birga.
- Play/Pause, boshiga qaytish, joriy vaqt / umumiy vaqt.
- Video yuklanayotganda vaqt sakrab ketmaydi — kutib turadi.
- Timeline bo'sh bo'lsa, kutubxonada tanlangan fayl ko'rsatiladi.
- Ekran nisbati: 16:9, 9:16, 1:1.

### Timeline
- Haqiqiy vaqt shkalasi (fayllarning haqiqiy davomiyligi bo'yicha).
- Video va audio yo'laklari, klip uzunligi vaqtga mos.
- Playhead: vaqt shkalasini bosish yoki sudrash orqali.
- Kattalashtirish / kichraytirish (zoom).
- Klipni tanlash, chetidan sudrab qisqartirish (trim).
- Kompyuterda kliplarni sudrab tartiblash va kutubxonadan sudrab qo'shish.
- Bekor qilish / qaytarish (100 qadamgacha).
- Klaviatura: Probel — ijro, Delete — o'chirish, Ctrl+Z — bekor qilish, Ctrl+Shift+Z / Ctrl+Y — qaytarish.

### Klip sozlamalari
- Boshlanish va tugash vaqtini aniq kiritish yoki −/+ (0.1 soniya) tugmalari — telefonda ham qulay.
- Ovoz balandligi (0–100%).
- Playhead joyida bo'lish (split), nusxa olish, chapga/o'ngga surish, o'chirish.

### Eksport sozlamalari
- Sifat: 720p, 1080p, 4K; ekran nisbati; kadr tezligi 24/30/60; siqish sifati.
- Chiqish o'lchami va davomiyligi hisoblab ko'rsatiladi (masalan 1080×1920).
- "Eksportni boshlash" tugmasi faol emas va sababi ochiq yozilgan: haqiqiy render 6-bosqichda.

### AI yordamchi
- Topshiriq yozish mumkin, lekin AI ulanmaganligi har javobda ochiq aytiladi.
- Takliflar orasida "Videoni musiqaga mos qilib edit qil" bor — 8-bosqichda ishlaydi.

### Telefon uchun alohida interfeys
- Yuqorida ko'rish oynasi (aylantirganda ham ko'rinib turadi).
- Uchta bo'lim: Media / Montaj / AI.
- Kattaroq tugmalar, klip chetlari doim ko'rinadi, aniq vaqt kiritish maydonlari.

## Yaratilgan fayllar
```
src/features/video-editor/
  types.ts                       ma'lumot turlari
  exportSize.ts                  chiqish o'lchami hisobi
  media/validateFile.ts          format va hajm tekshiruvi
  media/probeMedia.ts            faylni ochib ma'lumot va kichik rasm olish
  media/useMediaLibrary.ts       kutubxona: navbat, bekor qilish, o'chirish
  timeline/timelineMath.ts       joylashuv va vaqt hisoblari
  timeline/timelineReducer.ts    montaj amallari va bekor qilish tarixi
  timeline/playbackStore.ts      ijro vaqti (tez yangilanish uchun alohida)
  components/ImportDialog.tsx
  components/MediaLibrary.tsx
  components/PreviewPlayer.tsx
  components/Timeline.tsx
  components/ClipInspector.tsx
  components/ExportDialog.tsx
  components/AiPanel.tsx
src/lib/useMediaQuery.ts
```

## O'zgartirilgan fayllar
- `src/features/video-editor/VideoEditorPage.tsx` — to'liq qayta yozildi (endi faqat qismlarni birlashtiradi).
- `src/features/video-editor/video-editor.css` — yangi joylashuv.
- `src/design-system/Icon.tsx` — yangi ikonalar (undo, redo, zoom, qaychi, nusxa, minus...).
- `src/i18n/uz.ts`, `en.ts` — yangi matnlar.

## Testlar (brauzerda, haqiqiy fayllar bilan)
| Sinov | Natija |
|---|---|
| 2 video + 1 audio + matn fayl + buzilgan MKV ni birga sudrab tashlash | Video va audio tayyor, matn rad etildi, MKV "o'qib bo'lmadi" xatosi bilan |
| Davomiylik, o'lcham, kichik rasm | To'g'ri (masalan 00:04.4 · 640×360) |
| Timeline ijrosi | Vaqt yuradi, A sahnadan B sahnaga to'g'ri o'tdi, musiqa 4-soniyada to'xtadi |
| Tugash vaqtini 2.0 ga kiritish | Klip 2.0 soniya, umumiy vaqt qayta hisoblandi |
| Chetidan sudrab qisqartirish | 2.0 → 3.0 soniya |
| Playhead 1.0 da bo'lish | Klip ikkiga bo'lindi |
| Bekor qilish / qaytarish (tugma va klaviatura) | Ishladi |
| Delete va keyin Ctrl+Z | Klip o'chdi va qaytdi |
| Telefon (375px), planshet, kompyuter | Ko'rinishlar tekshirildi |
| `npm run build`, `npm run lint` | Xatosiz |

### Sinov paytida topilib tuzatilgan xatolar
1. Ba'zi WebM fayllar "Tekshirilmoqda…" holatida qotib qolardi — tuzatildi.
2. Klaviatura qisqa tugmalari ba'zi hollarda ishlamasdi — tuzatildi.
3. Klipni chetidan sudrash ba'zi brauzerlarda ishlamay qolishi mumkin edi — tuzatildi.
4. O'rta o'lchamdagi ekranda chap panel klip sozlamalari ustiga chiqib qolardi — tuzatildi.

## Qo'shimcha: dizayn ranglari o'zgardi (foydalanuvchi so'rovi)
- Fon: deyarli to'liq qora (`#070708`), panellar biroz ochroq qora.
- Tugmalar va aksent: olcha qizil (`#c1121f`), ikkinchi aksent och qizil (`#ff6b76`).
- Xato/o'chirish rangi pushti-qizil (`#fb7196`) — asosiy tugmalar bilan aralashmasligi uchun.
- Logo va favicon yangi ranglarda. Telefondagi yuqori va pastki panellar to'liq qora.
- Barcha ranglar `src/styles/tokens.css` da — boshqa joylarda alohida rang yozilmaydi.

## Subtitr (keyingi bosqichlarda)
Foydalanuvchi so'rovi: subtitr faqat xohlaganda qo'shiladi ("Subtitr" tugmasi yoki AI'ga aytish).
Rejadagi tartibda: subtitr yo'lagi va videoga yozish — 6-bosqich, avtomatik subtitr — 8-bosqich.

## Hali ishlamaydigan qismlar (ochiq aytilgan)
- Haqiqiy MP4 eksport — 6-bosqich (FFmpeg).
- AI montaj, jumladan musiqaga mos avtomatik montaj — 8-bosqich.
- Loyihani saqlash — sahifa yangilansa ish yo'qoladi (7-bosqich). Sahifani yopishda ogohlantirish chiqadi.
- O'tish effektlari, matn/subtitr yo'lagi, rang sozlash — keyingi bosqichlarda (FFmpeg bilan birga).
- Rasm fayllarini qo'shish — hali yo'q.

## Cheklovlar
- Brauzer o'qiy olmaydigan kodekdagi videolar (masalan, ba'zi MKV yoki iPhone'ning HEVC MOV fayllari Chrome'da) hozir ochilmaydi. 6-bosqichda server FFmpeg orqali ularni o'qiy oladi.
- Haqiqiy telefonda sinalmadi (brauzerdagi telefon o'lchamida sinaldi). Telefonda klip chetini barmoq bilan sudrash qiyin bo'lishi mumkin — shuning uchun −/+ tugmalari qo'shilgan.
- Juda uzun yoki ko'p videoli loyihalarda kuchsiz kompyuterda ijro sekinlashishi mumkin.
