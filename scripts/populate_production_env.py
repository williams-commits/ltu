#!/usr/bin/env python3

import getpass
import os
import re
import secrets
import stat
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit, urlunsplit


PLACEHOLDERS = {
    "DOMAIN": {"wallet.example.com"},
    "ROOT_REDIRECT_URL": {"https://example.com"},
    "NEXT_PUBLIC_APP_URL": {"https://wallet.example.com/mem"},
}
MANAGED_KEYS = (
    "DOMAIN",
    "ROOT_REDIRECT_URL",
    "NEXT_PUBLIC_APP_URL",
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "DATABASE_URL",
    "JWT_SECRET",
    "WALLET_BACKUP_ENCRYPTION_KEY",
    "TREASURY_PASSPHRASE",
    "ADMIN_MNEMONIC",
    "SUPPORT_MNEMONIC",
)
GENERATED_KEYS = (
    "JWT_SECRET",
    "WALLET_BACKUP_ENCRYPTION_KEY",
    "TREASURY_PASSPHRASE",
)


def parse_value(raw_value: str) -> str:
    value = raw_value.strip()
    if len(value) >= 2 and value[0] == value[-1] == "'":
        return re.sub(r"\\(['\\])", r"\1", value[1:-1])
    if len(value) >= 2 and value[0] == value[-1] == '"':
        return value[1:-1]
    return value


def validate_domain(domain: str) -> str:
    domain = domain.strip().lower()
    if not re.fullmatch(
        r"(?=.{1,253}\Z)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))+",
        domain,
    ):
        raise ValueError("Enter a valid DNS hostname without a scheme, port, or path.")
    return domain


def validate_redirect_url(destination: str) -> str:
    parsed = urlsplit(destination)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or any(character.isspace() for character in destination)
        or "\n" in destination
        or "\r" in destination
    ):
        raise ValueError("Enter an absolute HTTPS URL without credentials or whitespace.")
    return destination


def validate_wallet_url(wallet_url: str, domain: str) -> str:
    parsed = urlsplit(wallet_url)
    if (
        parsed.scheme != "https"
        or parsed.hostname != domain
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path.rstrip("/") != "/mem"
        or parsed.query
        or parsed.fragment
        or any(character.isspace() for character in wallet_url)
    ):
        raise ValueError("NEXT_PUBLIC_APP_URL must be https://DOMAIN/mem without credentials or extras.")
    return wallet_url


def read_settings(lines: list[str]) -> tuple[dict[str, str], dict[str, int]]:
    values: dict[str, str] = {}
    indexes: dict[str, int] = {}
    for index, line in enumerate(lines):
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            continue
        key, raw_value = line.split("=", 1)
        key = key.strip()
        if key not in MANAGED_KEYS:
            continue
        if key in indexes:
            raise ValueError(f"{key} appears more than once in the environment file.")
        indexes[key] = index
        values[key] = parse_value(raw_value)

    missing = [key for key in MANAGED_KEYS if key not in values]
    if missing:
        raise ValueError(f"Environment template is missing required keys: {', '.join(missing)}")
    return values, indexes


def is_placeholder(key: str, value: str) -> bool:
    return "replace_with_" in value or value in PLACEHOLDERS.get(key, set())


def ask_domain() -> str:
    return validate_domain(
        input("Wallet domain (hostname only, e.g. wallet.example.org): ")
    )


def ask_redirect_url() -> str:
    destination = input("HTTPS URL for requests to the bare domain root: ").strip()
    return validate_redirect_url(destination)


def ask_mnemonic(key: str) -> str:
    label = key.replace("_", " ").lower()
    phrase = getpass.getpass(f"Enter the newly generated {label} BIP39 phrase (input hidden): ")
    confirmation = getpass.getpass(f"Confirm the {label} BIP39 phrase (input hidden): ")
    phrase = " ".join(phrase.strip().lower().split())
    confirmation = " ".join(confirmation.strip().lower().split())
    if not phrase or phrase != confirmation:
        raise ValueError(f"The {label} phrases were empty or did not match.")
    if len(phrase.split()) not in {12, 15, 18, 21, 24}:
        raise ValueError(f"The {label} phrase must contain 12, 15, 18, 21, or 24 words.")
    return phrase


def database_password_from_url(database_url: str, database: str, user: str) -> str:
    parsed = urlsplit(database_url)
    if parsed.scheme != "postgresql" or parsed.hostname != "db" or parsed.port != 5432:
        raise ValueError("DATABASE_URL must use the production Postgres service at db:5432.")
    if unquote(parsed.username or "") != user:
        raise ValueError("DATABASE_URL username does not match POSTGRES_USER.")
    if unquote(parsed.path.removeprefix("/")) != database:
        raise ValueError("DATABASE_URL database does not match POSTGRES_DB.")
    password = unquote(parsed.password or "")
    if not password:
        raise ValueError("DATABASE_URL must include a database password.")
    return password


def build_database_url(database: str, user: str, password: str) -> str:
    return urlunsplit(
        (
            "postgresql",
            f"{quote(user, safe='')}:{quote(password, safe='')}@db:5432",
            f"/{quote(database, safe='')}",
            "schema=public",
            "",
        )
    )


def configure_values(values: dict[str, str]) -> tuple[dict[str, str], list[str]]:
    updated = dict(values)
    changed: list[str] = []

    for key in GENERATED_KEYS:
        if is_placeholder(key, updated[key]):
            updated[key] = secrets.token_hex(32)
            changed.append(key)

    if is_placeholder("DOMAIN", updated["DOMAIN"]):
        updated["DOMAIN"] = ask_domain()
        changed.append("DOMAIN")
    else:
        updated["DOMAIN"] = validate_domain(updated["DOMAIN"])

    if is_placeholder("ROOT_REDIRECT_URL", updated["ROOT_REDIRECT_URL"]):
        updated["ROOT_REDIRECT_URL"] = ask_redirect_url()
        changed.append("ROOT_REDIRECT_URL")
    else:
        updated["ROOT_REDIRECT_URL"] = validate_redirect_url(updated["ROOT_REDIRECT_URL"])

    if is_placeholder("NEXT_PUBLIC_APP_URL", updated["NEXT_PUBLIC_APP_URL"]):
        updated["NEXT_PUBLIC_APP_URL"] = f"https://{updated['DOMAIN']}/mem"
        changed.append("NEXT_PUBLIC_APP_URL")
    else:
        updated["NEXT_PUBLIC_APP_URL"] = validate_wallet_url(
            updated["NEXT_PUBLIC_APP_URL"], updated["DOMAIN"]
        )

    database = updated["POSTGRES_DB"]
    user = updated["POSTGRES_USER"]
    if not database or not user:
        raise ValueError("POSTGRES_DB and POSTGRES_USER must not be empty.")

    password_missing = is_placeholder("POSTGRES_PASSWORD", updated["POSTGRES_PASSWORD"])
    url_missing = is_placeholder("DATABASE_URL", updated["DATABASE_URL"])
    if password_missing and url_missing:
        updated["POSTGRES_PASSWORD"] = secrets.token_hex(32)
        updated["DATABASE_URL"] = build_database_url(
            database, user, updated["POSTGRES_PASSWORD"]
        )
        changed.extend(("POSTGRES_PASSWORD", "DATABASE_URL"))
    elif password_missing:
        updated["POSTGRES_PASSWORD"] = database_password_from_url(
            updated["DATABASE_URL"], database, user
        )
        changed.append("POSTGRES_PASSWORD")
    elif url_missing:
        updated["DATABASE_URL"] = build_database_url(
            database, user, updated["POSTGRES_PASSWORD"]
        )
        changed.append("DATABASE_URL")
    elif database_password_from_url(
        updated["DATABASE_URL"], database, user
    ) != updated["POSTGRES_PASSWORD"]:
        raise ValueError("POSTGRES_PASSWORD and DATABASE_URL contain different passwords.")

    for key in ("ADMIN_MNEMONIC", "SUPPORT_MNEMONIC"):
        if is_placeholder(key, updated[key]) or not updated[key]:
            updated[key] = ask_mnemonic(key)
            changed.append(key)

    if updated["ADMIN_MNEMONIC"] == updated["SUPPORT_MNEMONIC"]:
        raise ValueError("ADMIN_MNEMONIC and SUPPORT_MNEMONIC must be different phrases.")
    if any("\n" in value or "\r" in value for value in updated.values()):
        raise ValueError("Environment values must not contain line breaks.")
    return updated, changed


def write_settings(path: Path, lines: list[str], values: dict[str, str], indexes: dict[str, int]) -> None:
    replacements = {indexes[key]: key for key in MANAGED_KEYS}
    output: list[str] = []
    for index, line in enumerate(lines):
        key = replacements.get(index)
        if key is None:
            output.append(line)
            continue
        newline = "\r\n" if line.endswith("\r\n") else "\n" if line.endswith("\n") else ""
        escaped_value = values[key].replace("\\", "\\\\").replace("'", "\\'")
        output.append(f"{key}='{escaped_value}'{newline}")

    file_descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{path.name}.", dir=path.parent
    )
    try:
        with os.fdopen(file_descriptor, "w", encoding="utf-8") as temporary_file:
            temporary_file.writelines(output)
            temporary_file.flush()
            os.fsync(temporary_file.fileno())
        os.chmod(temporary_name, stat.S_IRUSR | stat.S_IWUSR)
        os.replace(temporary_name, path)
    finally:
        if os.path.exists(temporary_name):
            os.unlink(temporary_name)


def populate(path: Path) -> list[str]:
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"{path} must be an existing regular file; run make prod-env first.")
    os.chmod(path, stat.S_IRUSR | stat.S_IWUSR)
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    values, indexes = read_settings(lines)
    updated, changed = configure_values(values)
    if changed:
        write_settings(path, lines, updated, indexes)
    return changed


def main() -> int:
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        print("Run this setup command in an interactive terminal so mnemonic input remains hidden.", file=sys.stderr)
        return 1
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".env.production")
    try:
        changed = populate(path)
    except ValueError as error:
        print(f"Production environment setup failed: {error}", file=sys.stderr)
        return 1

    if changed:
        print(f"Updated {path} fields: {', '.join(changed)}. Secret values were not displayed.")
        print("Confirm both BIP39 phrases and back up this file securely.")
        print("Mnemonic word count was checked; Prisma seed validates each phrase's BIP39 checksum.")
    else:
        print(f"No template values found in {path}; existing configuration was left unchanged.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
