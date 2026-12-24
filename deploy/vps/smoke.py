"""Exercise the release through a loopback HTTPS proxy with a disposable CA and DB."""
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import ssl
import subprocess
import tempfile
import time
from contextlib import contextmanager

archive = Path(__file__).resolve().parents[2] / "dist/delve-linux-x64.tar.gz"


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@contextmanager
def server(command, port, env):
    proc = subprocess.Popen(command, env=env)
    try:
        for _ in range(150):
            if proc.poll() is not None:
                raise RuntimeError("Server stopped during startup")
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=1):
                    break
            except OSError:
                time.sleep(.1)
        else:
            raise TimeoutError(command)
        yield
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=6)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def request(path, status=200, method="GET", body=None, headers=None):
    conn = http.client.HTTPSConnection("localhost", https_port, context=context, timeout=8)
    conn.request(method, path, json.dumps(body) if body is not None else None,
                 {"Content-Type": "application/json", **(headers or {})})
    response = conn.getresponse()
    assert response.status == status, (path, response.status)
    return response


def run():
    pin = str(secrets.randbelow(90000000) + 10000000)
    result = subprocess.check_output(["node", "scripts/provision.ts", "--name", "Test",
                                      "--sample"], env=dict(env, OWNER_PIN=pin), text=True)
    code = re.search(r"Business code: (\w+)", result)[1]
    with server(["node", "server.js"], port, env):
        assert json.load(request("/api/v1/health")) == {"ok": True}
        assert b"_next/static" in request("/").read()
        request("/login")
        request("/api/v1/admin/login", 403, "POST", {})
        request("/api/v1/businesses", 403, "POST", {})
        request("/api/v1/me", 401)
        redirect = request("/home", 307).getheader("location")
        print("Redirect", redirect)
        login = request("/api/v1/auth/login", 200, "POST",
                        {"businessCode": code, "username": "owner", "pin": pin})
        cookie = login.getheader("set-cookie")
        assert "Secure" in cookie and "HttpOnly" in cookie
        auth = {"Authorization": "Bearer " + json.load(login)["token"]}
        assert json.load(request("/api/v1/snapshot", headers=auth))["products"]
        stream = request("/api/v1/events", headers=auth)
        assert stream.readline().startswith(b"retry:")
        request("/api/v1/business", 200, "PATCH", {"name": "Updated"},
                {"Cookie": cookie.split(";")[0], "Origin": f"https://localhost:{https_port}"}).read()
        assert any(b"Updated" in stream.readline() for _ in range(5))
        stream.close()
        subprocess.run(["node", "ops/backup.mjs"], env=env, check=True)
    restored = work / "restored"
    shutil.copytree(next((work / "backups").glob("platform-*")), restored)
    with server(["node", "server.js"], port, dict(env, DATA_DIR=str(restored))):
        assert json.load(request("/api/v1/snapshot", headers=auth))["business"]["name"] == "Updated"
    assert redirect.startswith(("/login?", f"https://localhost:{https_port}/login?")), redirect
    print("PASS: HTTPS, login, API, SSE, backup and restored session")


with tempfile.TemporaryDirectory() as temp:
    work = Path(temp)
    subprocess.run(["tar", "-xzf", archive, "-C", work], check=True)
    os.chdir(work)
    (work / "backups").mkdir()
    port, https_port = free_port(), free_port()
    env = dict(PATH=os.environ["PATH"], HOME=temp, HOSTNAME="127.0.0.1", PORT=str(port),
               DATA_DIR=str(work / "data"), BACKUP_DIR=str(work / "backups"),
               NODE_ENV="production", TRUST_PROXY="1", NEXT_TELEMETRY_DISABLED="1")
    config = Path("ops/Caddyfile").read_text().replace("pos.example.com {",
             f"localhost:{https_port} {{\n bind 127.0.0.1\n tls internal").replace(":3000", f":{port}")
    Path("Caddyfile").write_text("{\n admin off\n skip_install_trust\n auto_https disable_redirects\n}\n" + config)
    with server(["caddy", "run", "--config", "Caddyfile"], https_port, env):
        context = ssl.create_default_context(cafile=str(work / ".local/share/caddy/pki/authorities/local/root.crt"))
        run()
