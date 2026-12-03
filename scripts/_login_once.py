import json, urllib.request, urllib.error
body = json.dumps({"email": "sahil.malwatrolley@gmail.com", "password": "Sahil123"}).encode()
req = urllib.request.Request(
    "http://127.0.0.1:8000/api/auth/login",
    data=body,
    headers={"Content-Type": "application/json"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=20) as r:
        print(r.status, r.read()[:200])
except urllib.error.HTTPError as e:
    print(e.code, e.read()[:300])
