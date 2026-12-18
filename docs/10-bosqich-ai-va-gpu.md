# 10-bosqich — OpenAI AI bo'limlari, GPU render va to'lov oynasi

Sana: 2026-12-18
Git branch: `bosqich-10/ai-gpu`
Holat: kod tayyor (commit qilinmagan). **Haqiqiy OpenAI va haqiqiy RunPod bilan hali sinalmagan** (kalit va to'lov sizdan kerak).

## 1. Bosqich
Siz so'ragan 3 ish: (1) AI bo'limlariga OpenAI ulash, har bo'lim o'z vazifasini bilsin va eslab qolsin; (2) GPU ijarasi orqali render; (3) to'lov oynasini ilovaga chiqarish.

## 2. Bajarilgan ishlar
- **OpenAI** (`server/aiApi.ts`): kalitni siz Sozlamalarga o'zingiz kiritasiz; u faqat shu kompyuterda saqlanadi va brauzerga qaytarilmaydi. Kunlik so'rovlar chegarasi (standart 100) va har javobga chegara bor, shunda pul ruxsatsiz ketmaydi.
- **Bo'limlarning vazifasi**: "Montaj direktori" (Video Editor) faqat montaj va subtitr bilan shug'ullanadi; "3D rejissyor" (3D Studio) faqat shablon va sozlamalar bilan. Ular o'z doirasidan tashqari narsani bajarmaydi va tegishli bo'limni ko'rsatadi.
- **Xotira**: har bo'lim siz aytgan doimiy afzalliklarni (brend rangi, uslub) alohida eslab qoladi. Panelda "Xotira" ro'yxati bor: istalganini o'chirish mumkin. Bir bo'lim ikkinchisining xotirasini ko'rmaydi.
- **Xavfsizlik**: OpenAI'ga faqat yozgan topshiriqingiz, qisqa sozlama ma'lumoti va xotira ketadi; video, rasm, musiqa hech qachon yuborilmaydi. Model javobi qat'iy tekshiriladi: faqat ruxsat etilgan amallar o'tadi.
- **Video Editor AI**: OpenAI topshiriqni tushunadi (erkin gap), montaj esa avvalgidek lokal bajariladi. OpenAI xato qilsa, shu aytiladi va lokal qoidalar bilan davom etadi. Kalitsiz hammasi lokal ishlayveradi.
- **3D Studio AI**: shablon, matn, ranglar, material, kamera, davomiylikni o'zgartiradi; "Qaytarish" tugmasi bor. Renderni siz o'zingiz boshlaysiz.
- **GPU render** (RunPod Serverless): Blender skripti Cycles va GPU'ni qo'llaydi; ishchi (`tools/runpod/handler.py`, `Dockerfile`) tayyor; ilova serveri ishni RunPod'ga yuboradi, navbat/kadr progressini kuzatadi, natijani oladi. Bekor qilinsa RunPod'ga ham bekor qilish ketadi. Har ishga vaqt chegarasi (standart 20 daqiqa).
- **To'lov oynasi** (3D Studio → Render → "GPU serverda" → "GPU ijarasi va to'lov"): 4 qadam: hisobni to'ldirish, API kalit, endpoint yaratish, kalitni kiritish. Har pullik render oldidan ogohlantirish va tasdiq so'raladi. To'lovni siz RunPod saytida qilasiz: ilova karta ma'lumotini so'ramaydi, ko'rmaydi, saqlamaydi. Sozlamalar sahifasida ham OpenAI va GPU kartalari bor.
- Qadamma-qadam yo'riqnoma: `docs/gpu-sozlash.md`.

## 3. Sinov natijalari
| Sinov | Natija |
|---|---|
| Soxta OpenAI serveri (pul ketmaydi) | Vazifa bo'yicha amallar, xotira (bo'lim o'zinikini eslaydi, boshqasinikini ko'rmaydi), begona amal rad etildi, noto'g'ri qiymatlar tuzatildi, kunlik chegara, noto'g'ri kalit |
| Brauzerda (soxta OpenAI) | Kalit saqlash, 3D Studio sozlamalarni o'zgartirdi va "Qaytarish" ishladi, Video Editor tez montaj + subtitr qildi, OpenAI xatosida lokal rejim |
| Soxta RunPod serveri | So'rov to'g'ri shaklda ketdi (Cycles, GPU, namunalar, vaqt chegarasi), navbat → kadr progressi → tayyor video yuklandi, bekor qilish RunPod'ga yetdi, noto'g'ri kalit/endpoint aniq xato berdi |
| Blender Cycles (shu kompyuterda, CPU) | Bitta kadr to'g'ri chiqdi (GPU yo'qligi uchun CPU'ga o'tdi) |
| Xavfsizlik | Tashqi sayt, sarlavhasiz so'rov, noto'g'ri format, noma'lum bo'lim: rad etildi |
| `tsc`, `eslint` | Toza |

## 4. Sinalmagan (halol)
- **Haqiqiy OpenAI** bilan: model nomi (standart `gpt-4o-mini`), javob shakli va narxlar haqiqiy kalit bilan birinchi so'rovda aniq bo'ladi.
- **Haqiqiy RunPod** bilan: Docker qurilishi, GPU (OPTIX/CUDA) yoqilishi, sovuq start vaqti, narx. Ishchi to'liq mahalliy ishga tushirilmadi: faqat kadrlar progressi tasdiqlandi (kompyuter kuchsiz, bu sinovni to'xtatdim), tayyor video qaytarish qismi ishchi tomonida sinalmagan.
- RunPod saytidagi tugma nomlari yo'riqnomadagidan farq qilishi mumkin.
- Tayyor video serverdan ~8 MB gacha qaytariladi; kattasi xato beradi.
- **Telefon va planshet**: ilova hozir sizning kompyuteringizda ishlaydi. Qurilmalarda ishlashi uchun ilova internetda joylashtirilishi kerak (11-bosqich). GPU render kompyuterni yuklamaydi, lekin telefondan boshqarish shuni kutadi.

## 5. Sizdan nima kerak
1. platform.openai.com da kalit yarating va hisobni to'ldiring → ilova Sozlamalariga qo'ying.
2. RunPod: to'lov oynasidagi qadamlar bo'yicha hisobni to'ldiring, kalit va endpoint yarating (loyihani GitHub'ga yuklash kerak bo'ladi: havola bering).
3. Shundan keyin birga sinaymiz: avval arzon (360p, 3 s) GPU render.
