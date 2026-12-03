"""Triage data for latest 2 CRM bugs: GST invoice reload + Akram 9555/5006 on OM."""
from __future__ import annotations

import json
import re
from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()


def q(sql, **params):
    return db.execute(text(sql), params).mappings().all()


try:
    print("=== AKRAM VENDORS / LABOUR ===")
    for row in q(
        """
        SELECT 'vendor' AS kind, id, name, status, deleted_at
        FROM crm_vendors
        WHERE LOWER(name) LIKE '%akram%'
        UNION ALL
        SELECT 'labour', id, name, status, deleted_at
        FROM crm_labour
        WHERE LOWER(name) LIKE '%akram%'
        """
    ):
        print(dict(row))

    print("\n=== VEHICLE-LIKE 9555 / 5006 IN JOBS ===")
    for row in q(
        """
        SELECT id, vehicle_number, customer_name, vendor_name, status, deleted_at,
               LEFT(CAST(created_at AS CHAR), 19) AS created_at
        FROM crm_jobs
        WHERE deleted_at IS NULL
          AND (
            vehicle_number LIKE '%9555%' OR vehicle_number LIKE '%5006%'
            OR customer_name LIKE '%9555%' OR customer_name LIKE '%5006%'
            OR vendor_name LIKE '%Akram%' OR vendor_name LIKE '%akram%'
          )
        ORDER BY created_at DESC
        LIMIT 40
        """
    ):
        print(dict(row))

    print("\n=== SELL CHALLANS / INVOICES with 9555/5006 or GST recent ===")
    # discover columns
    for table in ("crm_sell_challans", "crm_invoices", "crm_job_sheets", "crm_estimates"):
        try:
            cols = [c["Field"] for c in q(f"SHOW COLUMNS FROM {table}")]
            print(table, "cols_sample", cols[:25])
        except Exception as e:
            print(table, "ERR", e)

    print("\n=== SEARCH vehicle fields across likely tables ===")
    # Use information_schema-ish via SHOW and LIKE on common columns
    for table, col in [
        ("crm_jobs", "vehicle_number"),
        ("crm_job_sheets", "vehicle_number"),
        ("crm_sell_challans", "vehicle_number"),
        ("crm_invoices", "vehicle_number"),
        ("crm_inspections", "vehicle_number"),
        ("crm_estimates", "vehicle_number"),
        ("crm_om_entries", "vehicle_number"),
    ]:
        try:
            rows = q(
                f"""
                SELECT id, {col} AS vehicle, deleted_at,
                       LEFT(CAST(created_at AS CHAR),19) AS created_at
                FROM {table}
                WHERE ({col} LIKE '%9555%' OR {col} LIKE '%5006%')
                ORDER BY created_at DESC
                LIMIT 20
                """
            )
            print(table, len(rows))
            for r in rows:
                print(" ", dict(r))
        except Exception as e:
            print(table, "skip", str(e).split("\n")[0][:120])

    print("\n=== RECENT INVOICES count / sample ===")
    try:
        n = q("SELECT COUNT(*) c FROM crm_invoices WHERE deleted_at IS NULL")[0]["c"]
        print("invoices_active", n)
        for r in q(
            """
            SELECT id, invoice_no, vehicle_number, customer_name, status, deleted_at,
                   LEFT(CAST(updated_at AS CHAR),19) AS updated_at
            FROM crm_invoices
            WHERE deleted_at IS NULL
            ORDER BY updated_at DESC
            LIMIT 10
            """
        ):
            print(dict(r))
    except Exception as e:
        print("invoice err", e)

finally:
    db.close()
