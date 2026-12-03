"""Render SHANU ledger PDFs to PNG for visual extraction."""
from pathlib import Path

import fitz

DIR = Path(r"c:\Users\PC\.cursor\projects\c-Users-PC-Desktop-crm-malwatrolley-com\attachments\87dd3624-d8de-460e-a5c2-832673308a97")
OUT = Path(r"c:\Users\PC\Desktop\crm.malwatrolley.com\backend\scripts\_shanu_pdf_pages")
OUT.mkdir(exist_ok=True)

wanted = [
    "final_may__SHANU_SHARUKH_2026-08-13_1.pdf",
    "final_june__SHANU_SHARUKH_2026-08-13_1.pdf",
    "july__SHANU_SHARUKH_2026-08-13_1.pdf",
    "vendor_ledger_sep_-SHANU_SHARUKH_2026-11-07_1.pdf",
    "vendor_ledger_SHANU_SHARUKH_2026-09-08_1.pdf",
]

for name in wanted:
    pdf = DIR / name
    doc = fitz.open(pdf)
    print(f"{name}: pages={doc.page_count} size={pdf.stat().st_size}")
    for i, page in enumerate(doc, 1):
        pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
        dest = OUT / f"{pdf.stem}_p{i}.png"
        pix.save(str(dest))
        print(f"  -> {dest.name} {pix.width}x{pix.height}")
