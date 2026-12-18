# GPU render (RunPod) ni sozlash: qadamlar

Maqsad: 3D renderni kuchli video-kartali serverda bajarish. Shunda kompyuter, telefon va planshet yuklanmaydi.
**Bu pullik xizmat.** To'lovni siz RunPod saytida o'zingiz qilasiz; ilova karta ma'lumotini so'ramaydi va saqlamaydi.

> Eslatma: RunPod saytining tugmalari va nomlari vaqt o'tishi bilan o'zgarishi mumkin. Quyidagi qadamlar umumiy yo'nalish; kerak bo'lsa RunPod'ning rasmiy "Serverless" yo'riqnomasiga qarang.
> Bu ishchi (Docker) hali **haqiqiy RunPod'da sinalmagan**: mahalliy qismlari (Blender skripti, ishchi kodi, ilovaning RunPod bilan gaplashishi) sinalgan, GPU serverda ishlashi birinchi sinovda aniq bo'ladi.

## 1. Hisob va to'lov (siz qilasiz)
1. runpod.io da ro'yxatdan o'ting.
2. "Billing" sahifasida hisobni kichik summaga to'ldiring (masalan, 10 AQSH dollari yetarli sinov uchun). Ilovadagi Sozlamalar → "GPU render" kartasida "RunPod to'lov sahifasi" havolasi bor.
3. Hisobdagi pulni o'zingiz nazorat qilasiz: pul tugasa, render to'xtaydi, boshqa narsa yechilmaydi.

## 2. API kaliti (siz qilasiz)
RunPod → Settings → API Keys → yangi kalit yarating. Uni **hech kimga yubormang**, faqat ilovaning Sozlamalar sahifasiga qo'ying.

## 3. Ishchini (Docker) RunPod'ga ulash
Ishchi kodi shu loyihada tayyor: `tools/runpod/Dockerfile` va `tools/runpod/handler.py`. RunPod uni loyiha repozitoriyasidan o'zi quradi (kompyuteringizga Docker o'rnatish shart emas):

1. Loyihani GitHub'dagi **shaxsiy (private)** repozitoriyga yuklang (hozir remote yo'q: havolani menga bering, men ulayman; yuklashdan oldin sizdan so'rayman).
2. RunPod → Serverless → New Endpoint → "GitHub Repo" manbasini tanlang va GitHub'ni ulang.
3. Repo va branchni tanlang. **Dockerfile yo'li:** `tools/runpod/Dockerfile`. **Build konteksti:** repozitoriya ildizi.
4. Sozlamalar (pulni tejash uchun):
   - GPU: arzonroq 16–24 GB kartalardan biri.
   - **Active workers: 0** (hech kim ishlatmasa, pul ketmaydi).
   - **Max workers: 1**.
   - Idle timeout: 5 soniya.
   - Execution timeout: 1800 soniya.
5. Birinchi qurilish 10–20 daqiqa olishi mumkin.
6. Tayyor bo'lgach, endpoint sahifasidagi **Endpoint ID** ni nusxalang.

## 4. Ilovaga kiritish
Ilova → Sozlamalar → "GPU render (RunPod)": kalit va Endpoint ID ni qo'ying → "Saqlash".

## 5. Birinchi sinov (arzon)
1. 3D Studio → shablon → "Render".
2. "Qayerda render qilinadi": **GPU serverda**.
3. Sifat **360p**, davomiylik **3 s**, "Tez": eng arzon sinov.
4. "Renderni boshlash" → ilova pullik ekanini ogohlantiradi → tasdiqlang.
5. Birinchi ishga tushish (sovuq start) 1–3 daqiqa olishi mumkin.

## Cheklovlar
- Tayyor video serverdan to'g'ridan-to'g'ri ~8 MB gacha qaytariladi. Undan kattasi "juda katta" xatosi bilan to'xtaydi (keyin fayl saqlash xizmati qo'shiladi). Qisqa video yoki past sifat tanlang.
- GPU rejimi doim Cycles (sifatli yorug'lik) ishlatadi: "Tez" 32, "Yuqori sifat" 128 namuna.
- Telefon va planshetdan render bu bosqichda to'liq ishlamaydi: ilova hozir sizning kompyuteringizda ishlaydi. Qurilmalardan foydalanish uchun ilova internetda joylashtirilishi kerak (11-bosqich: hisob va bulut).
