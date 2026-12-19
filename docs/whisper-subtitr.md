# Avtomatik subtitr (Whisper): qanday ishlaydi

Video Editor → **Montaj** → **Subtitr** (yoqing) → til tanlang → **Avtomatik yozish (Whisper)**.

## Nima qiladi
- Timeline'dagi video kliplar tovushini shu kompyuterda tanib, matn va vaqtlarni subtitr qatorlariga yozadi.
- Kesilgan kliplar ham to'g'ri joylashadi (manba video bir marta tahlil qilinadi, gaplar kliplarga moslanadi).
- Ko'rinishi: **So'zma-so'z** (ekranda bitta so'z, so'zning haqiqiy vaqti bilan) yoki **Qisqa qator** (bitta qatorga sig'adigan, ~28 belgigacha). Ekranda doim faqat bir qator ko'rinadi.
- Subtitr rasmning ichida turadi: 16:9 video 9:16 kadrga qora chiziqlar bilan sig'dirilganda ham subtitr qora chiziqqa tushmaydi (ko'rinishda ham, eksportda ham).
- Tanish sahifa darajasida ishlaydi: Media/Montaj/AI bo'limlari almashsa ham to'xtamaydi.
- Qayta bosilsa, avtomatik qatorlar almashtiriladi, qo'lda yozilganlari saqlanadi. Natijani hamisha qo'lda tekshirib tuzating.
- Tovush internetga chiqmaydi.

## O'rnatilgan narsalar (shu kompyuterda)
- `C:\Users\User\editora-data\whisper-venv`: faster-whisper (Python, ~313 MB), `av` kutubxonasi 14–16 versiyada ushlanishi kerak (17+ versiya mos kelmaydi).
- `C:\Users\User\editora-data\whisper-models`: `base` (~142 MB) va `small` (~464 MB) modellari. Ilova `small` bor bo'lsa, uni ishlatadi.
- Loyiha kodi: `tools/whisper/transcribe.py`, `server/subtitleApi.ts`, `src/features/video-editor/subtitles/`.

## Cheklovlar (halol)
- Sinov faqat **inglizcha** sintez qilingan nutq bilan o'tdi. **O'zbek tilini** Whisper umuman, ayniqsa kichik modellar, ingliz yoki ruschadan yomonroq taniydi. `small` yaxshiroq, lekin haqiqiy o'zbekcha nutq bilan sinalmagan.
- Tezlik (kuchsiz kompyuter): 8 soniyalik audio `base` bilan ~18 soniya, `small` bilan ~126 soniya (model xotiraga birinchi yuklanishi ham shunga kiradi). Uzun videoda `small` juda sekin bo'lishi mumkin; haqiqiy tezlik uzun fayl bilan o'lchanmagan.
- Manba fayl 150 MB gacha va 30 daqiqagacha. Faqat video yo'lakdagi tovushlar tanitiladi, audio yo'lakchalar emas.
- Subtitr videoga yozib chiqarilishi avvalgi (6-bosqich) kod orqali; bu yangi qismda o'zgarmagan.

## O'zbekcha model (uz-small)

- O'zbek tiliga qayta o'qitilgan Whisper small: `yuldashev222/whisper-small-uz-v1-ct2` (Apache-2.0, 967 MB).
- Joyi: `~/editora-data/whisper-models/custom/uz-small/` (`custom/<nom>/model.bin` bo'lsa, ilova uni o'zi topadi).
- "Nutq tili: O'zbekcha" tanlansa, ilova shu modelni ishlatadi; boshqa tillarda oddiy small/base.
- Sinov (38 s o'zbekcha video, shu kompyuter): ~5 daqiqa, matn deyarli to'g'ri; oddiy small modeli bilan imlo juda buzuq edi.
- Sozlamalar: `no_repeat_ngram_size=3`, `repetition_penalty=1.1`, `temperature=0` (gapsiz joyda qotib qolmasligi uchun),
  tutuq belgili bo'laklar ("bo" + "'lgan") bitta so'zga qo'shiladi, gap boshi katta harf bilan.
