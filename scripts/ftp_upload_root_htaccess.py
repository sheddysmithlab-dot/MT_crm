from ftplib import FTP
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env.ftp"
HTACCESS = ROOT / "website" / "new_website-main" / "deploy-root.htaccess"


def load(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        data[k.strip()] = v.strip().strip('"').strip("'")
    return data


def main() -> None:
    if not HTACCESS.is_file():
        raise SystemExit(f"Missing {HTACCESS}")
    env = load(ENV)
    host = env["FTP_HOST"].replace("ftp://", "").rstrip("/")
    port = int(env.get("FTP_PORT", "21"))
    ftp = FTP()
    ftp.connect(host, port, timeout=60)
    ftp.login(env["FTP_USER"], env["FTP_PASS"])
    ftp.set_pasv(True)
    # CRM user starts in /public_html
    print("PWD", ftp.pwd())
    with HTACCESS.open("rb") as fh:
        ftp.storbinary("STOR .htaccess", fh)
    print("Uploaded public_html/.htaccess")
    ftp.quit()


if __name__ == "__main__":
    main()
