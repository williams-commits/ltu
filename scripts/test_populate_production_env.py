import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote, urlsplit

import populate_production_env as setup


REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
ADMIN_PHRASE = "alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima"
SUPPORT_PHRASE = "mango nectar olive peach quince raisin spinach tomato vanilla walnut xigua yam"


class PopulateProductionEnvTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.environment_file = Path(self.temporary_directory.name) / ".env.production"
        template = (REPOSITORY_ROOT / ".env.production.example").read_text(encoding="utf-8")
        self.environment_file.write_text(template, encoding="utf-8")

    def tearDown(self) -> None:
        self.temporary_directory.cleanup()

    def populate_template(self) -> list[str]:
        with (
            patch(
                "builtins.input",
                side_effect=["wallet.production.example.org", "https://landing.example.org"],
            ),
            patch.object(
                setup.getpass,
                "getpass",
                side_effect=[ADMIN_PHRASE, ADMIN_PHRASE, SUPPORT_PHRASE, SUPPORT_PHRASE],
            ),
            patch.object(
                setup.secrets,
                "token_hex",
                side_effect=["a" * 64, "b" * 64, "c" * 64, "d" * 64],
            ),
        ):
            return setup.populate(self.environment_file)

    def test_generates_secrets_and_matching_database_url(self) -> None:
        changed = self.populate_template()
        text = self.environment_file.read_text(encoding="utf-8")
        values, _ = setup.read_settings(text.splitlines(keepends=True))

        self.assertIn("JWT_SECRET", changed)
        self.assertIn("DATABASE_URL", changed)
        self.assertEqual(values["DOMAIN"], "wallet.production.example.org")
        self.assertEqual(values["ROOT_REDIRECT_URL"], "https://landing.example.org")
        self.assertEqual(
            values["NEXT_PUBLIC_APP_URL"],
            "https://wallet.production.example.org/mem",
        )
        self.assertEqual(values["POSTGRES_PASSWORD"], "d" * 64)
        self.assertEqual(
            unquote(urlsplit(values["DATABASE_URL"]).password or ""),
            values["POSTGRES_PASSWORD"],
        )
        self.assertEqual(values["ADMIN_MNEMONIC"], ADMIN_PHRASE)
        self.assertEqual(values["SUPPORT_MNEMONIC"], SUPPORT_PHRASE)
        self.assertEqual(stat.S_IMODE(self.environment_file.stat().st_mode), 0o600)
        self.assertEqual(text.count(ADMIN_PHRASE), 1)
        self.assertIn("COINGECKO_API_URL=https://api.coingecko.com/api/v3", text)

    def test_rerun_preserves_existing_secrets_and_does_not_prompt(self) -> None:
        self.populate_template()
        before = self.environment_file.read_text(encoding="utf-8")
        with (
            patch("builtins.input", side_effect=AssertionError("unexpected prompt")),
            patch.object(setup.getpass, "getpass", side_effect=AssertionError("unexpected prompt")),
        ):
            changed = setup.populate(self.environment_file)

        self.assertEqual(changed, [])
        self.assertEqual(self.environment_file.read_text(encoding="utf-8"), before)

    def test_rejects_mismatched_database_password_without_modifying_file(self) -> None:
        self.populate_template()
        content = self.environment_file.read_text(encoding="utf-8")
        content = content.replace(
            f"POSTGRES_PASSWORD='{'d' * 64}'",
            f"POSTGRES_PASSWORD='{'e' * 64}'",
        )
        self.environment_file.write_text(content, encoding="utf-8")
        before = self.environment_file.read_text(encoding="utf-8")

        with self.assertRaisesRegex(ValueError, "different passwords"):
            setup.populate(self.environment_file)

        self.assertEqual(self.environment_file.read_text(encoding="utf-8"), before)


if __name__ == "__main__":
    unittest.main()
