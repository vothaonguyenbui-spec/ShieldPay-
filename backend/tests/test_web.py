import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

with mock.patch.dict(os.environ, {"SHIELDPAY_INVITE_CODES": "ma-thu", "SHIELDPAY_DB": str(Path(tempfile.mkdtemp()) / "web.db")}):
    from shieldpay import VERSION, server

from fastapi.testclient import TestClient

from shieldpay import cloud_start


class Web(unittest.TestCase):
    def setUp(self):
        self.web = TestClient(server.app)

    def test_page_and_every_file_it_names(self):
        page = self.web.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn("script-src 'self'", page.headers["content-security-policy"])
        for path in re.findall(r'<script src="([^"]+)"', page.text) + ["styles.css"]:
            self.assertEqual(self.web.get("/" + path).status_code, 200, path)

    def test_config_is_the_web_one(self):
        text = self.web.get("/config.js").text
        self.assertIn("SHIELDPAY_WEB = true", text)
        self.assertIn(f"SERVER_VERSION = {VERSION};", text)
        self.assertNotIn("localhost", text)

    def test_other_files_are_not_served(self):
        for path in ("manifest.json", "background.js", "README.md", "index.html", "../backend/shieldpay.db", "%2e%2e/backend/run_server.sh", "shared/../config.js"):
            self.assertIn(self.web.get("/" + path).status_code, (404, 200) if path.endswith("config.js") else (404,), path)
            self.assertNotIn("localhost", self.web.get("/" + path).text)

    def test_commands_still_come_first(self):
        self.assertEqual(self.web.post("/v1/version").json(), {"version": VERSION})
        self.assertEqual(self.web.post("/v1/phone/read", json={}).status_code, 401)


class Keys(unittest.TestCase):
    def test_only_known_names_are_loaded(self):
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as file:
            file.write("GEMINI_API_KEY=a=b\nPATH=/xau\nBRAVE_API_KEY=\nSHIELDPAY_INVITE_CODES=x\n")
        with mock.patch.dict(os.environ, {"PATH": "/tot"}, clear=True):
            cloud_start.load_keys(file.name)
            self.assertEqual(dict(os.environ), {"GEMINI_API_KEY": "a=b", "PATH": "/tot", "SHIELDPAY_INVITE_CODES": "x"})


if __name__ == "__main__":
    unittest.main()
