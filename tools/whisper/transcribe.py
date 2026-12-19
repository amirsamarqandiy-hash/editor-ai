"""Whisper (faster-whisper) bilan ovozdan matn. Faqat lokal: model oldindan yuklangan bo'lishi kerak, internet ishlatilmaydi.

Chaqirish: python transcribe.py <audio.wav> <til|auto> <model> <modellar-papkasi>
Chiqish qatorlari: EDITORA_PROGRESS <0..1>, EDITORA_RESULT <json>, EDITORA_ERROR <kod>.
"""
import json
import os
import sys


def main():
    wav, language, model_name, models_dir = sys.argv[1:5]
    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
    os.environ["HF_HUB_OFFLINE"] = "1"
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("EDITORA_ERROR whisper-missing", flush=True)
        sys.exit(3)
    # O'zbekchaga moslangan kabi qo'shimcha modellar: <modellar>/custom/<nom> papkasida
    custom = os.path.join(models_dir, "custom", model_name)
    source = custom if os.path.isfile(os.path.join(custom, "model.bin")) else model_name
    try:
        model = WhisperModel(source, device="cpu", compute_type="int8", download_root=models_dir, local_files_only=True, cpu_threads=3)
    except Exception:
        print("EDITORA_ERROR model-missing", flush=True)
        sys.exit(3)

    segments, info = model.transcribe(
        wav,
        language=None if language == "auto" else language,
        beam_size=1,
        vad_filter=True,
        word_timestamps=True,
        condition_on_previous_text=False,
        # Bir gapni qayta-qayta yozib "aylanib qolish"ning oldini oladi (moslangan modellarda uchraydi)
        no_repeat_ngram_size=3,
        repetition_penalty=1.1,
        # Qayta urinishsiz: gapsiz (musiqa/sukut) joyda 6 marta qayta tanishga urinib vaqt yo'qotmaydi
        temperature=0.0,
    )
    total = max(info.duration, 0.1)
    result = []
    sentence_start = True  # o'zbekcha model kichik harf bilan yozadi: gap boshini kattalashtiramiz
    for segment in segments:
        text = segment.text.strip()
        if any(ch.isalnum() for ch in text):  # faqat tinish belgisidan iborat "gap"lar tashlanadi
            words = []
            for w in segment.words or []:
                word = w.word.strip()
                if not word:
                    continue
                # "bo" + "'lgan", "11" + "-kun": tutuq/chiziqcha bilan boshlangan bo'lak oldingi so'zga qo'shiladi
                if words and (word[0] in "'’ʻʼ`-" or not any(ch.isalnum() for ch in word)):
                    words[-1]["word"] += word
                    words[-1]["end"] = round(w.end, 2)
                    sentence_start = word[-1] in ".!?…"
                    continue
                if sentence_start and word[0].islower():
                    word = word[0].upper() + word[1:]
                sentence_start = word[-1] in ".!?…"
                words.append({"start": round(w.start, 2), "end": round(w.end, 2), "word": word})
            if words:
                text = " ".join(w["word"] for w in words)
            result.append({"start": round(segment.start, 2), "end": round(segment.end, 2), "text": text, "words": words})
        print(f"EDITORA_PROGRESS {min(1.0, segment.end / total):.3f}", flush=True)
    print("EDITORA_RESULT " + json.dumps({"language": info.language, "duration": round(info.duration, 2), "segments": result}, ensure_ascii=False), flush=True)


main()
