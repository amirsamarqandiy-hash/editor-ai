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
    try:
        model = WhisperModel(model_name, device="cpu", compute_type="int8", download_root=models_dir, local_files_only=True, cpu_threads=3)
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
    )
    total = max(info.duration, 0.1)
    result = []
    for segment in segments:
        text = segment.text.strip()
        if text:
            words = [
                {"start": round(w.start, 2), "end": round(w.end, 2), "word": w.word.strip()}
                for w in (segment.words or [])
                if w.word.strip()
            ]
            result.append({"start": round(segment.start, 2), "end": round(segment.end, 2), "text": text, "words": words})
        print(f"EDITORA_PROGRESS {min(1.0, segment.end / total):.3f}", flush=True)
    print("EDITORA_RESULT " + json.dumps({"language": info.language, "duration": round(info.duration, 2), "segments": result}, ensure_ascii=False), flush=True)


main()
