"""WhatsApp capture → media OCR/STT → Z.AI Flash item extract → rate_list_memory → inbox.

Pipeline (per capture / analysis job):
  1. Load message + media from 28-day vault (or legacy disk path)
  2. Vision OCR for image/document when AI vision enabled (default Z.AI glm-4.6v-flash)
  3. STT for voice/audio when AI STT enabled (server models)
  4. AI JSON-array extract of work line items (work_name, qty, unit, category, notes)
  5. Compare each line against crm_rate_list_memory
  6. Persist WaCaptureItem + extracted_json; mark analysis ready for review
"""
from __future__ import annotations

import base64
import json
import re
import uuid
from datetime import datetime
from decimal import Decimal
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.models_whatsapp import WaAiSettings, WaAnalysisJob, WaCapture, WaCaptureItem, WaCaptureMedia
from app.services.whatsapp_ai_client import analyze_image, chat_complete, transcribe_audio_zai


VEHICLE_RE = re.compile(
    r"\b([A-Z]{2}\s?\d{1,2}\s?[A-Z]{1,3}\s?\d{1,4})\b",
    re.I,
)

PLACEHOLDER_MSG_RE = re.compile(
    r"^\[(image|voice|audio|document|video|pdf)[^\]]*\]$"
    r"|attachment from whatsapp"
    r"|^loading[.…]*$",
    re.I,
)

AMOUNT_RE = re.compile(
    r"(?:total|grand\s*total|net\s*amount|amount|amt|bill)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)"
    r"|(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)",
    re.I,
)
DOC_NO_RE = re.compile(
    r"(?:invoice|bill|challan|estimate|doc|voucher|ref|no\.?|number)\s*[#:\-]?\s*([A-Z0-9][\w\-/]{2,24})",
    re.I,
)
PARTY_RE = re.compile(
    r"(?:party|customer|vendor|supplier|from|m/?s\.?|name)\s*[:\-]\s*([^\n,]{3,80})",
    re.I,
)


def _is_placeholder_message(text: Optional[str]) -> bool:
    t = (text or "").strip()
    if not t:
        return True
    return bool(PLACEHOLDER_MSG_RE.search(t))


def _extract_header_fields(text: str) -> dict[str, Any]:
    header: dict[str, Any] = {}
    if not text:
        return header
    am = AMOUNT_RE.search(text)
    if am:
        raw = (am.group(1) or am.group(2) or "").replace(",", "")
        if raw:
            header["amount"] = raw
    dm = DOC_NO_RE.search(text)
    if dm:
        header["doc_no"] = dm.group(1).strip()
    pm = PARTY_RE.search(text)
    if pm:
        header["party"] = pm.group(1).strip()[:120]
    return header


def _pdf_text(data: bytes) -> str:
    try:
        from io import BytesIO

        from pypdf import PdfReader

        reader = PdfReader(BytesIO(data))
        parts = []
        for page in reader.pages[:6]:
            parts.append(page.extract_text() or "")
        return "\n".join(parts).strip()
    except Exception:
        return ""

WORK_HINTS = [
    (r"hydraulic|jack|hose", "Hydraulic jack repair"),
    (r"leaf\s*spring|patta", "Leaf spring / patta"),
    (r"trolley|trailer", "Trolley / trailer body"),
    (r"dumper|tipper", "Dumper / tipper body"),
    (r"paint|painting|dent", "Denting / painting"),
    (r"cabin", "Cabin repair"),
    (r"windshield|glass", "Windshield replacement"),
    (r"chassis|sub[\s-]?frame", "Chassis / sub-frame"),
    (r"welding", "Welding / fabrication"),
    (r"estimate|quotation|rate", "Quotation / estimate enquiry"),
    (r"invoice|tax\s*invoice|gst", "Invoice / bill"),
    (r"tyre|tire|khattali", "Tyre / khattali work"),
]


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def _similarity(a: str, b: str) -> float:
    na, nb = _norm(a), _norm(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    if na in nb or nb in na:
        return 0.9
    return SequenceMatcher(None, na, nb).ratio()


def load_rate_memory(db: Session, limit: int = 4000) -> list[dict[str, Any]]:
    """Flat material rows from crm_rate_list_memory (+ nested items JSON)."""
    rows: list[dict[str, Any]] = []
    try:
        result = db.execute(
            text(
                """
                SELECT id, material_name, category_id, actual_price, selling_price, rate, list_name, items
                FROM crm_rate_list_memory
                WHERE deleted_at IS NULL
                ORDER BY updated_at DESC
                LIMIT :lim
                """
            ),
            {"lim": limit},
        )
        for r in result.mappings().all():
            name = (r.get("material_name") or "").strip()
            if name and (r.get("list_name") or "") != "tyre_work_memory":
                rate = float(r.get("selling_price") or r.get("rate") or r.get("actual_price") or 0)
                rows.append(
                    {
                        "id": r["id"],
                        "material_name": name,
                        "category_id": r.get("category_id") or "",
                        "rate": rate,
                        "actual_price": float(r.get("actual_price") or 0),
                        "selling_price": float(r.get("selling_price") or r.get("rate") or 0),
                    }
                )
            items = r.get("items")
            if isinstance(items, str):
                try:
                    items = json.loads(items)
                except Exception:  # noqa: BLE001
                    items = None
            if isinstance(items, list):
                for it in items:
                    if not isinstance(it, dict):
                        continue
                    n = (it.get("material_name") or it.get("name") or it.get("item") or "").strip()
                    if not n:
                        continue
                    rate = float(it.get("selling_price") or it.get("rate") or it.get("actual_price") or 0)
                    rows.append(
                        {
                            "id": it.get("id") or r["id"],
                            "material_name": n,
                            "category_id": it.get("category_id") or it.get("category") or "",
                            "rate": rate,
                            "actual_price": float(it.get("actual_price") or 0),
                            "selling_price": float(it.get("selling_price") or it.get("rate") or 0),
                        }
                    )
    except Exception:  # noqa: BLE001
        db.rollback()
    return rows


def match_rate(work_name: str, rates: list[dict[str, Any]], min_score: float = 0.55) -> Optional[dict[str, Any]]:
    best = None
    best_score = 0.0
    for r in rates:
        score = _similarity(work_name, r["material_name"])
        if score > best_score:
            best_score = score
            best = r
    if best and best_score >= min_score:
        return {**best, "match_score": round(best_score, 3)}
    return None


def heuristic_extract(text: str, module: Optional[str]) -> list[dict[str, Any]]:
    msg = (text or "").strip()
    if not msg:
        return []
    # Skip useless placeholder captions
    low = msg.lower()
    if low in {"[image]", "[voice]", "[audio]", "[document]", "[video]", "loading…", "loading..."}:
        return []
    items: list[dict[str, Any]] = []
    for pattern, label in WORK_HINTS:
        if re.search(pattern, msg, re.I):
            items.append(
                {
                    "work_name": label,
                    "qty": 1,
                    "unit": "job",
                    "category": module or "",
                    "notes": "heuristic",
                }
            )
    if not items:
        # Split invoice-like lines into candidates
        lines = [ln.strip(" -•\t") for ln in re.split(r"[\n\r]+", msg) if ln.strip()]
        for ln in lines[:8]:
            if len(ln) < 4:
                continue
            if re.search(r"\d", ln) or len(ln.split()) >= 2:
                items.append(
                    {
                        "work_name": ln[:120],
                        "qty": 1,
                        "unit": "pcs",
                        "category": module or "",
                        "notes": "line",
                    }
                )
    if not items:
        items.append(
            {
                "work_name": msg[:120],
                "qty": 1,
                "unit": "pcs",
                "category": module or "",
                "notes": "raw message",
            }
        )
    return items[:8]


def ai_extract_items(
    *,
    api_key: str,
    provider: str,
    model: str,
    text: str,
    module: Optional[str],
    rates_sample: list[str],
    base_url: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Extract line items via Z.AI Flash — JSON array only."""
    sample = "\n".join(f"- {n}" for n in rates_sample[:40])
    mod = module or "unknown"
    prompt = (
        "From this WhatsApp workshop message, return ONLY a JSON array of line items.\n"
        'Each object: {"work_name":str,"qty":number,"unit":str,"category":str,"notes":str}\n'
        f"Module hint: {mod}. Prefer work_name from known rate list when it fits.\n"
        f"Known names:\n{sample}\n\n"
        f"Text:\n{text[:3500]}\n"
    )
    raw = chat_complete(
        api_key=api_key,
        provider=provider,
        model=model,
        messages=[{"role": "user", "content": prompt}],
        max_tokens=1200,
        temperature=0.1,
        base_url=base_url,
    )
    arr_match = re.search(r"\[[\s\S]*\]", raw)
    if not arr_match:
        return []
    try:
        data = json.loads(arr_match.group(0))
    except Exception:  # noqa: BLE001
        return []
    if not isinstance(data, list):
        return []
    out: list[dict[str, Any]] = []
    for it in data:
        if not isinstance(it, dict):
            continue
        name = str(it.get("work_name") or it.get("name") or it.get("item") or "").strip()
        if not name:
            continue
        try:
            qty = float(it.get("qty") or it.get("quantity") or 1)
        except (TypeError, ValueError):
            qty = 1.0
        out.append(
            {
                "work_name": name[:512],
                "qty": qty if qty > 0 else 1.0,
                "unit": str(it.get("unit") or "pcs")[:32],
                "category": str(it.get("category") or module or "")[:128],
                "notes": str(it.get("notes") or "ai")[:512],
            }
        )
    return out[:12]


def _decrypt_key(row: WaAiSettings) -> Optional[str]:
    from app.api.routes.whatsapp_inbox import _decrypt_secret

    return _decrypt_secret(row.api_key_cipher)


def _read_media_bytes(db: Session, media: WaCaptureMedia) -> Optional[tuple[bytes, str]]:
    """Return (bytes, mime) from vault or legacy disk path."""
    mime = (media.mime_type or "application/octet-stream").split(";")[0].strip()
    vid = getattr(media, "vault_id", None)
    if vid:
        try:
            from app.services import file_vault as vault

            vault.ensure_schema(db)
            row = vault.get_active(db, file_id=vid)
            if not row:
                # also allow recently deleted metadata if disk still there
                from app.db.models_file_vault import FileVault

                row = db.query(FileVault).filter(FileVault.id == vid).first()
            if row:
                return vault.read_bytes(row), (row.mime_type or mime)
        except Exception as exc:  # noqa: BLE001
            print(f"[wa-ai] vault read failed {vid}: {exc}")

    rel = str(media.storage_path or "").replace("\\", "/").lstrip("/")
    if not rel:
        return None
    cleaned = rel[8:] if rel.startswith("uploads/") else rel
    candidates: list[Path] = []
    try:
        from app.services import file_vault as vault

        # storage_path may be "file_vault/..." or "uploads/wa_media/..." or "wa_media/..."
        candidates.append(vault.absolute_path(cleaned))
        candidates.append(vault.UPLOAD_ROOT / cleaned)
        candidates.append(vault.UPLOAD_ROOT.parent / rel)
    except Exception:  # noqa: BLE001
        pass
    candidates.append(Path("/app") / rel)
    candidates.append(Path("/app/uploads") / cleaned)
    for path in candidates:
        try:
            if path.is_file():
                return path.read_bytes(), mime
        except OSError:
            continue
    return None


def _media_data_url(data: bytes, mime: str) -> str:
    b64 = base64.b64encode(data).decode("ascii")
    return f"data:{mime};base64,{b64}"


def _enrich_from_media(db: Session, capture: WaCapture, ai: Optional[WaAiSettings], api_key: Optional[str]) -> dict[str, Any]:
    """Fill ocr_text / transcript_text from attached media when possible."""
    info: dict[str, Any] = {"ocr": False, "stt": False, "media": 0, "errors": []}
    media_rows = (
        db.query(WaCaptureMedia)
        .filter(WaCaptureMedia.capture_id == capture.id)
        .order_by(WaCaptureMedia.sort_order.asc())
        .all()
    )
    info["media"] = len(media_rows)
    if not media_rows:
        return info

    provider = (ai.provider if ai else None) or "zai"
    base_url = getattr(ai, "base_url", None) if ai else None
    vision_on = bool(ai and ai.enabled and ai.vision_enabled and api_key)
    stt_on = bool(ai and ai.enabled and ai.stt_enabled and api_key)
    vision_model = (getattr(ai, "vision_model", None) if ai else None) or "glm-4.6v-flash"
    stt_model = (getattr(ai, "stt_model", None) if ai else None) or "browser"

    ocr_parts: list[str] = []
    transcript_parts: list[str] = []

    for media in media_rows:
        kind = (media.media_kind or capture.media_type or "").lower()
        packed = _read_media_bytes(db, media)
        if not packed:
            info["errors"].append(f"missing file for media {media.id}")
            continue
        data, mime = packed
        mime_l = (mime or "").lower()

        is_pdf = mime_l.startswith("application/pdf") or (media.file_name or "").lower().endswith(".pdf")
        if is_pdf:
            pdf_txt = _pdf_text(data)
            if pdf_txt:
                ocr_parts.append(pdf_txt[:8000])
                info["ocr"] = True
            else:
                info["errors"].append("pdf text empty — image OCR still preferred for scans")
            continue

        if kind in ("image", "document", "video") or mime_l.startswith("image/"):
            if not vision_on:
                info["errors"].append("vision skipped (AI off or no key)")
                continue
            if not (mime_l.startswith("image/") or kind == "image"):
                if not mime_l.startswith("image/"):
                    info["errors"].append(f"unsupported mime for vision: {mime_l}")
                    continue
            try:
                prompt = (
                    "Read this WhatsApp workshop image and extract all readable text as plain lines "
                    "(vehicle number, party name, line items, amounts). "
                    "Keep Hindi/English spellings. No markdown."
                )
                text_out = analyze_image(
                    api_key=api_key or "",
                    image_url_or_data=_media_data_url(data, mime_l or "image/jpeg"),
                    prompt=prompt,
                    provider=provider,
                    vision_model=vision_model,
                    max_tokens=1600,
                    base_url=base_url,
                )
                if text_out.strip():
                    ocr_parts.append(text_out.strip())
                    info["ocr"] = True
            except Exception as exc:  # noqa: BLE001
                info["errors"].append(f"vision: {exc}"[:240])

        elif kind in ("voice", "audio") or mime_l.startswith("audio/"):
            if not stt_on:
                info["errors"].append("stt skipped (AI off or no key)")
                continue
            if (stt_model or "").lower() in ("", "browser"):
                info["errors"].append("stt_model=browser — server needs glm-asr-2512 or whisper-1")
                continue
            try:
                if provider == "zai" or "glm-asr" in (stt_model or "").lower():
                    text_out = transcribe_audio_zai(
                        api_key=api_key or "",
                        file_bytes=data,
                        filename=media.file_name or "wa-audio.ogg",
                        model=stt_model if "glm-asr" in (stt_model or "") else "glm-asr-2512",
                        base_url=base_url,
                    )
                else:
                    # OpenAI whisper-compatible
                    text_out = transcribe_audio_zai(
                        api_key=api_key or "",
                        file_bytes=data,
                        filename=media.file_name or "wa-audio.ogg",
                        model=stt_model or "whisper-1",
                        base_url=base_url or "https://api.openai.com/v1",
                    )
                if text_out.strip():
                    transcript_parts.append(text_out.strip())
                    info["stt"] = True
            except Exception as exc:  # noqa: BLE001
                info["errors"].append(f"stt: {exc}"[:240])

    if ocr_parts:
        capture.ocr_text = "\n".join(ocr_parts)[:8000]
    if transcript_parts:
        capture.transcript_text = "\n".join(transcript_parts)[:8000]
    return info


def analyze_capture(db: Session, capture: WaCapture) -> dict[str, Any]:
    rates = load_rate_memory(db)
    ai = db.query(WaAiSettings).order_by(WaAiSettings.created_at.asc()).first()
    api_key = _decrypt_key(ai) if ai else None

    media_info = _enrich_from_media(db, capture, ai, api_key)

    text_blob = "\n".join(
        filter(
            None,
            [
                capture.message_text,
                capture.ocr_text,
                capture.transcript_text,
            ],
        )
    )
    # Drop pure placeholders when OCR/transcript filled the real content
    if capture.ocr_text or capture.transcript_text:
        if _is_placeholder_message(capture.message_text):
            text_blob = "\n".join(filter(None, [capture.ocr_text, capture.transcript_text]))

    vehicle = capture.vehicle_no or None
    vm = VEHICLE_RE.search(text_blob or "")
    if vm:
        vehicle = vm.group(1).upper()
    header = _extract_header_fields(text_blob or "")

    items: list[dict[str, Any]] = []
    used_ai = False
    ai_error = None
    if ai and ai.enabled and api_key and text_blob.strip():
        provider = ai.provider or "zai"
        model = ai.model or "glm-4.5-flash"
        try:
            items = ai_extract_items(
                api_key=api_key,
                provider=provider,
                model=model,
                text=text_blob,
                module=capture.target_module,
                rates_sample=[r["material_name"] for r in rates[:80]],
                base_url=getattr(ai, "base_url", None),
            )
            used_ai = bool(items)
        except Exception as exc:  # noqa: BLE001
            ai_error = str(exc)[:400]
            items = []

    if not items:
        items = heuristic_extract(text_blob, capture.target_module)

    enriched = []
    matched = 0
    now = datetime.utcnow()
    db.query(WaCaptureItem).filter(
        WaCaptureItem.capture_id == capture.id,
        WaCaptureItem.source.in_(("ai", "heuristic", "rate_memory")),
    ).delete(synchronize_session=False)

    for idx, it in enumerate(items):
        hit = match_rate(it["work_name"], rates)
        if hit:
            rate = float(hit["selling_price"] or hit["rate"] or 0)
            rate_id = hit["id"]
            matched += 1
            if hit.get("match_score", 0) >= 0.8:
                it["work_name"] = hit["material_name"]
        else:
            rate = 0.0
            rate_id = None
        qty = float(it.get("qty") or 1) or 1
        amount = qty * rate
        row = WaCaptureItem(
            id=str(uuid.uuid4()),
            capture_id=capture.id,
            sort_order=idx,
            work_name=it["work_name"][:512],
            category=(it.get("category") or "")[:128] or None,
            qty=Decimal(str(qty)),
            unit=(it.get("unit") or "pcs")[:32],
            rate=Decimal(str(rate)),
            amount=Decimal(str(amount)),
            notes=(it.get("notes") or "")[:512] or None,
            source="rate_memory" if hit else ("ai" if used_ai else "heuristic"),
            rate_memory_id=rate_id,
            created_at=now,
            updated_at=now,
        )
        db.add(row)
        enriched.append(
            {
                "work_name": row.work_name,
                "qty": qty,
                "unit": row.unit,
                "rate": rate,
                "amount": amount,
                "rate_memory_id": rate_id,
                "match_score": hit.get("match_score") if hit else None,
                "source": row.source,
            }
        )

    capture.vehicle_no = vehicle
    if vehicle:
        capture.vehicle_no_norm = "".join(ch for ch in vehicle.upper() if ch.isalnum())
    capture.extracted_json = {
        "items": enriched,
        "header": header,
        "combined_text": (text_blob or "")[:4000],
        "rate_matches": matched,
        "rate_catalog_size": len(rates),
        "used_ai": used_ai,
        "media": media_info,
        "ai_error": ai_error,
        "module": capture.target_module,
        "page": capture.suggested_page,
        "filtered_at": now.isoformat() + "Z",
    }
    capture.analysis_status = "ready"
    capture.analysis_error = (ai_error or ("; ".join(media_info.get("errors") or [])[:480])) or None
    capture.analyzed_at = now
    capture.ai_confidence = Decimal(
        str(
            round(
                min(
                    0.99,
                    0.35
                    + 0.1 * matched
                    + (0.2 if used_ai else 0)
                    + (0.15 if media_info.get("ocr") or media_info.get("stt") else 0)
                    + (0.1 if header.get("doc_no") or header.get("amount") else 0),
                ),
                4,
            )
        )
    )
    capture.ai_doc_type = capture.suggested_page or capture.target_module or "inbox"
    if capture.status in (None, "pending", "analyzing"):
        capture.status = "pending"
    capture.updated_at = now
    return {
        "ok": True,
        "capture_id": capture.id,
        "items": len(enriched),
        "rate_matches": matched,
        "used_ai": used_ai,
        "ocr": bool(media_info.get("ocr")),
        "stt": bool(media_info.get("stt")),
        "target_module": capture.target_module,
        "analysis_status": capture.analysis_status,
        "media_errors": media_info.get("errors") or [],
    }


def _ensure_jobs_for_orphans(db: Session, limit: int = 20) -> int:
    """Captures stuck at analysis_status=queued without a job row."""
    pending_ids = {
        j.capture_id
        for j in db.query(WaAnalysisJob.capture_id)
        .filter(WaAnalysisJob.status.in_(("queued", "retry", "running")))
        .all()
    }
    caps = (
        db.query(WaCapture)
        .filter(WaCapture.analysis_status.in_(("queued", "error", "analyzing")))
        .order_by(WaCapture.created_at.asc())
        .limit(limit)
        .all()
    )
    n = 0
    now = datetime.utcnow()
    for cap in caps:
        if cap.id in pending_ids:
            continue
        media_type = (cap.media_type or "text").lower()
        job_type = "full"
        if media_type in ("image", "document"):
            job_type = "ocr"
        elif media_type in ("voice", "audio"):
            job_type = "stt"
        db.add(
            WaAnalysisJob(
                id=str(uuid.uuid4()),
                capture_id=cap.id,
                job_type=job_type,
                status="queued",
                attempts=0,
                created_at=now,
                updated_at=now,
            )
        )
        n += 1
    if n:
        db.flush()
    return n


def process_queued_jobs(db: Session, limit: int = 10) -> dict[str, Any]:
    orphans = _ensure_jobs_for_orphans(db, limit=max(limit, 10))
    jobs = (
        db.query(WaAnalysisJob)
        .filter(WaAnalysisJob.status.in_(("queued", "retry")))
        .order_by(WaAnalysisJob.created_at.asc())
        .limit(limit)
        .all()
    )
    results = []
    for job in jobs:
        job.status = "running"
        job.attempts = (job.attempts or 0) + 1
        job.locked_at = datetime.utcnow()
        job.locked_by = "pipeline"
        job.updated_at = datetime.utcnow()
        db.flush()
        cap = db.get(WaCapture, job.capture_id)
        if not cap:
            job.status = "failed"
            job.last_error = "capture missing"
            continue
        try:
            cap.analysis_status = "analyzing"
            out = analyze_capture(db, cap)
            job.status = "done"
            job.last_error = None
            results.append(out)
        except Exception as e:  # noqa: BLE001
            job.status = "retry" if (job.attempts or 0) < 5 else "failed"
            job.last_error = str(e)[:500]
            cap.analysis_status = "error"
            cap.analysis_error = str(e)[:500]
            results.append({"ok": False, "capture_id": cap.id, "error": str(e)[:200]})
    db.commit()
    return {"processed": len(results), "orphans_queued": orphans, "results": results}


def analyze_capture_id(db: Session, capture_id: str) -> dict[str, Any]:
    cap = db.get(WaCapture, capture_id)
    if not cap:
        return {"ok": False, "error": "not found"}
    out = analyze_capture(db, cap)
    db.commit()
    return out
