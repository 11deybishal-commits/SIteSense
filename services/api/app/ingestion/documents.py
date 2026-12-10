import csv
import io
from typing import Any
import pymupdf as fitz
import openpyxl
from docx import Document as DocxDocument


def extract_document_segments(filename: str, mime_type: str, data: bytes) -> list[dict[str, Any]]:
    """
    Extract text and structured table segments with provenance coordinates
    (page_number, sheet_name, row_number).
    """
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    segments: list[dict[str, Any]] = []

    if ext == ".pdf" or mime_type == "application/pdf":
        doc = fitz.open(stream=data, filetype="pdf")
        for page_idx in range(len(doc)):
            page = doc[page_idx]
            text = page.get_text("text").strip()
            if text:
                segments.append({
                    "page_number": page_idx + 1,
                    "sheet_name": None,
                    "row_number": None,
                    "text": text,
                })
        doc.close()
        return segments

    if ext == ".csv" or mime_type == "text/csv":
        text_data = data.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text_data))
        for idx, row in enumerate(reader, start=2):
            row_dict = {str(k): ("" if v is None else str(v)) for k, v in row.items() if k is not None}
            text = " | ".join(f"{k}: {v}" for k, v in row_dict.items() if v != "")
            if text:
                segments.append({
                    "page_number": None,
                    "sheet_name": "csv",
                    "row_number": idx,
                    "text": text,
                    "row_data": row_dict,
                })
        return segments

    if ext == ".xlsx":
        wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            rows = list(ws.iter_rows(values_only=True))
            if not rows:
                continue
            headers = [str(h) if h is not None else f"col_{i+1}" for i, h in enumerate(rows[0])]
            for r_idx, row in enumerate(rows[1:], start=2):
                pairs = []
                row_dict = {}
                for h, val in zip(headers, row):
                    if val is not None and str(val).strip() != "":
                        s_val = str(val).strip()
                        pairs.append(f"{h}: {s_val}")
                        row_dict[h] = s_val
                if pairs:
                    segments.append({
                        "page_number": None,
                        "sheet_name": sheet_name,
                        "row_number": r_idx,
                        "text": " | ".join(pairs),
                        "row_data": row_dict,
                    })
        wb.close()
        return segments

    if ext == ".docx":
        doc = DocxDocument(io.BytesIO(data))
        para_idx = 0
        for p in doc.paragraphs:
            t = p.text.strip()
            if t:
                para_idx += 1
                segments.append({
                    "page_number": para_idx,
                    "sheet_name": None,
                    "row_number": None,
                    "text": t,
                })
        for t_idx, table in enumerate(doc.tables):
            for r_idx, row in enumerate(table.rows, start=1):
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    segments.append({
                        "page_number": None,
                        "sheet_name": f"table_{t_idx+1}",
                        "row_number": r_idx,
                        "text": " | ".join(cells),
                    })
        return segments

    return segments
