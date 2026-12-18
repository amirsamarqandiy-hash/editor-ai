# 7-bosqich — Loyihalarni saqlash va "Loyihalarim"

Sana: 2026-12-18
Git branch: `bosqich-7/loyihalar`
Holat: tugadi (commit qilinmagan), 8-bosqich uchun ruxsat kutilmoqda.

## 1. Bosqich
7-bosqich: backend va loyihalarni saqlash, qayta ochish, "Loyihalarim" sahifasi.

## 2. Bajarilgan ishlar
- **Saqlash xizmati** (lokal server): loyiha ma'lumotlari va fayllari shu kompyuterda `C:\Users\User\editora-data\projects\` papkasida saqlanadi. Papka kod papkasidan tashqarida, Git'ga tushmaydi. Boshqa joy kerak bo'lsa, `EDITORA_DATA_DIR` o'zgaruvchisi bilan almashtiriladi.
- **Video Editor**: "Saqlash" tugmasi va Ctrl+S; holat belgisi ("Hali saqlanmagan" / "Saqlanmagan o'zgarishlar bor" / "Saqlanmoqda 45%" / "Saqlangan"). Saqlanadi: nom, video va audio fayllar, timeline (kliplar, kesish, ovoz balandligi), ekran nisbati, eksport sozlamalari, subtitrlar.
- **3D Motion Studio**: xuddi shunday saqlash; nom, shablon, matnlar, ranglar, kamera, davomiylik, render sozlamalari va logo/mahsulot rasmlari saqlanadi.
- **"Loyihalarim" sahifasi**: kartalar (rasm, nom, tur, sana, klip soni, davomiylik, hajm), turi bo'yicha filtr, ochish, nomini o'zgartirish, o'chirish (tasdiqlash bilan). Server o'chiq bo'lsa, buni ochiq aytadi.
- **Saqlanmagan ish himoyasi**: brauzerni yopish/yangilash va ilova ichida boshqa sahifaga o'tishda ogohlantirish chiqadi.
- Chap pastdagi server belgisi haqiqiy holatni ko'rsatadi (har 10 soniyada tekshiriladi).
- Fayllar faqat bir marta yuboriladi: keyingi saqlashda faqat yangi fayllar va o'zgargan ma'lumot yuboriladi. Loyihadan olib tashlangan fayllar serverdan ham o'chadi.

**Qaror (siz bilishingiz kerak):** 1-bosqichdagi rejada "Python + FastAPI" yozilgan edi, lekin saqlash xizmati 6-bosqichdagi Node.js serveriga qo'shildi. Sabab: shu kompyuterda qo'shimcha dastur (Python paketlari, ma'lumotlar bazasi) o'rnatish va ikkinchi server ishlatish kerak bo'lmaydi; kompyuter esa kuchsiz (3.8 GB xotira). Ma'lumotlar bazasi o'rniga oddiy fayllar ishlatildi. Akkaunt va bulut (11-bosqich) kelganda bu qism boshqa serverga ko'chiriladi.

## 3. Yaratilgan fayllar
- `server/common.ts`, `server/projectsApi.ts`
- `src/services/projectsApi.ts`, `src/services/useServerStatus.ts`
- `src/features/projects/`: `ProjectsPage.tsx`, `projects.css`, `SaveBar.tsx`, `NavigationGuard.tsx`, `unsavedGuard.ts`, `validate.ts`
- `src/features/video-editor/project/`: `serialize.ts`, `useVideoProject.ts`
- `src/features/motion-studio/project/`: `serialize.ts`, `useMotionProject.ts`
- `docs/07-bosqich-loyihalarni-saqlash.md`

## 4. O'zgartirilgan fayllar
- `vite.config.ts` (loyihalar xizmati ulandi)
- `VideoEditorPage.tsx`, `MotionStudioPage.tsx`, `timelineReducer.ts` (loyihani yuklash amali), `useMediaLibrary.ts`
- `App.tsx`, `AppShell.tsx`, `shell.css`, `useRoute.ts`, `Icon.tsx` (saqlash ikonasi)
- `src/i18n/uz.ts`, `en.ts`, `HomePage.tsx`, `SettingsPage.tsx` (versiya 0.7.0)

## 5. Testlar
| Sinov | Natija |
|---|---|
| Server: yaratish, fayl yuklash (3 MB), qaytarib olish, nom o'zgartirish, o'chirish | Fayl bayt-bayt bir xil; hammasi ishladi |
| Server xavfsizligi: sarlavhasiz so'rov, begona sayt, begona manzil, yo'lni buzish (`../`), noto'g'ri id/tur, buzuq JSON | Hammasi rad etildi (403/404/400) |
| Video Editor: video yuklash → nom → Ctrl+S | Saqlandi, manzilga loyiha raqami yozildi |
| Sahifani to'liq yangilash → loyiha ochildi | Nom, klip, video (4 s) tiklandi; yolg'on "o'zgargan" belgisi chiqmadi |
| Musiqa qo'shish → saqlash → yangilash | Faqat musiqa yuborildi (video qayta yuborilmadi); ikkalasi tiklandi |
| Saqlanmagan holda boshqa sahifaga o'tish | Ogohlantirish oynasi chiqdi, sahifa o'zgarmadi |
| Ochilgan loyihadan 1080p eksport | Tayyor (6 s, 307 KB) |
| Motion: rasm yuklash → saqlash → yangilash | Nom, sozlamalar va rasm (200×200) tiklandi |
| Server o'chiq: o'zgartirish → saqlash | "Server ulanmagan: saqlab bo'lmaydi" belgisi va tushunarli xato xabari |
| "Loyihalarim": nomini o'zgartirish, o'chirish | Ishladi; loyiha papkasi diskdan ham o'chdi |
| Telefon o'lchami (375 px) | Chiroyli ko'rinadi |
| `tsc`, `lint`, `vite build` | Xatosiz |

Sinov ma'lumotlari vaqtinchalik papkada bo'ldi va o'chirildi; `editora-data` papkangizga tegilmadi.
**Sinalmagan:** katta (yuzlab MB) video bilan saqlash/ochish; telefonda haqiqiy ochish; Mac/Android/iPhone; bir vaqtda ikki oynada ishlash.

## 6. Nima ishlayapti
Kompyuterda `npm run dev` bilan ochilgan ilovada loyihani saqlash, yopib qayta ochish, ro'yxatdan topish, nomini o'zgartirish va o'chirish.

## 7. Hali ishlamaydigan qismlar
- Boshqa qurilmadan (telefon, planshet) loyihalarga kirish: akkaunt va bulut kerak (11-bosqich).
- Avtomatik saqlash yo'q: faqat "Saqlash" tugmasi yoki Ctrl+S.
- AI montaj (8-bosqich), Blender bilan haqiqiy 3D render (9-bosqich).
- Loyihadan nusxa olish va loyiha ichida o'zgarishlar tarixi yo'q.

## 8. Xatolar va cheklovlar
- Loyihani ochganda hamma fayl xotiraga o'qiladi: katta videolar uchun sekin bo'lishi mumkin (kuchsiz kompyuter).
- Bir loyihada ko'pi bilan 60 ta fayl, bitta fayl 2 GB gacha; jami 500 ta loyiha.
- Ikki oynada bir loyihani bir vaqtda tahrirlasangiz, oxirgi saqlagani oldingisini almashtiradi.
- Chap menyudan "Video Editor" bosilsa (loyiha ochiq paytda), manzildagi loyiha raqami yo'qoladi, lekin ish saqlanib turadi; sahifani yangilasangiz, bo'sh editor ochiladi (loyiha "Loyihalarim"da turadi).
- Ma'lumotlar shifrlanmagan va zaxira nusxasi olinmaydi: `editora-data` papkasini kompyuterdan o'chirib yuborsangiz, loyihalar yo'qoladi.
- Ilova tarqatilganda (boshqa foydalanuvchilarga) loyihalar xizmatini xavfsiz serverga ko'chirish kerak.

## 9. Sizdan nima kerak
- Ilovada o'zingizning videongiz bilan saqlab, yopib, qayta ochib ko'ring.
- Natijani ko'rsangiz, 8-bosqich (AI montaj) uchun ruxsat bering.
- Fikr: loyihalar `C:\Users\User\editora-data` papkasida turishi qulaymi, yoki boshqa joyni xohlaysizmi?

## 10. Keyingi bosqich (8): AI montaj
Videolarni tahlil qilish, eng yaxshi kadrlarni tanlash, musiqaga moslab montaj qilish. Pullik AI xizmatlari faqat sizning ruxsatingiz bilan ulanadi.
