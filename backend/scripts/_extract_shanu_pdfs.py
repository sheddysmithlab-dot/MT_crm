"""Extract text from SHANU/SHARUKH vendor ledger PDFs."""
from pathlib import Path

import fitz

DIR = Path(r"c:\Users\PC\.cursor\projects\c-Users-PC-Desktop-crm-malwatrolley-com\attachments\87dd3624-d8de-460e-a5c2-832673308a97")
OUT = Path(r"c:\Users\PC\Desktop\crm.malwatrolley.com\backend\scripts\_shanu_pdf_extract")
OUT.mkdir(exist_ok=True)

for pdf in sorted(DIR.glob("*.pdf")):
    doc = fitz.open(pdf)
    parts = [f"FILE: {pdf.name} pages={doc.page_count}"]
    for i, page in enumerate(doc, 1):
        parts.append(f"\n===== PAGE {i} =====\n")
        parts.append(page.get_text("text") or "")
    text = "\n".join(parts)
    dest = OUT / (pdf.stem + ".txt")
    dest.write_text(text, encoding="utf-8")
    print(f"{pdf.name}: {len(text)} chars -> {dest.name}")
