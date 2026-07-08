from __future__ import annotations

import argparse
import csv
import logging
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
WORK_DIR = ROOT / "data" / "processed" / "mysql_import"
LOG_DIR = ROOT / "logs"


def normalize_tsv(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    with source.open("r", encoding="utf-8-sig", newline="") as src, target.open(
        "w", encoding="utf-8", newline="\n"
    ) as dst:
        reader = csv.reader(src, delimiter="\t")
        writer = csv.writer(dst, delimiter="\t", lineterminator="\n")
        for row in reader:
            writer.writerow([cell.strip() for cell in row])


def mysql_path(path: Path) -> str:
    return path.resolve().as_posix().replace("'", "''")


def build_load_sql(database: str, files: dict[str, Path]) -> str:
    return f"""
USE `{database}`;
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE disk_tsar;
TRUNCATE TABLE pref_tsar;
TRUNCATE TABLE mod_detail;
TRUNCATE TABLE host_detail;
SET FOREIGN_KEY_CHECKS = 1;

LOAD DATA LOCAL INFILE '{mysql_path(files["host"])}'
INTO TABLE host_detail
CHARACTER SET utf8mb4
FIELDS TERMINATED BY '\\t'
LINES TERMINATED BY '\\n'
IGNORE 1 LINES
(hostid, hostname, owner, model, location1, location2);

LOAD DATA LOCAL INFILE '{mysql_path(files["mod"])}'
INTO TABLE mod_detail
CHARACTER SET utf8mb4
FIELDS TERMINATED BY '\\t'
LINES TERMINATED BY '\\n'
IGNORE 1 LINES
(mod, type, metric_desc, unit, tag);

LOAD DATA LOCAL INFILE '{mysql_path(files["disk"])}'
INTO TABLE disk_tsar
CHARACTER SET utf8mb4
FIELDS TERMINATED BY '\\t'
LINES TERMINATED BY '\\n'
IGNORE 1 LINES
(@ts, hostid, type, mod, value, tag)
SET
  ts = @ts,
  event_time = FROM_UNIXTIME(@ts / 1000),
  event_date = DATE(FROM_UNIXTIME(@ts / 1000)),
  event_hour = HOUR(FROM_UNIXTIME(@ts / 1000));

LOAD DATA LOCAL INFILE '{mysql_path(files["pref"])}'
INTO TABLE pref_tsar
CHARACTER SET utf8mb4
FIELDS TERMINATED BY '\\t'
LINES TERMINATED BY '\\n'
IGNORE 1 LINES
(@ts, hostid, type, mod, value, tag)
SET
  ts = @ts,
  event_time = FROM_UNIXTIME(@ts / 1000),
  event_date = DATE(FROM_UNIXTIME(@ts / 1000)),
  event_hour = HOUR(FROM_UNIXTIME(@ts / 1000));
"""


def run_mysql(mysql: str, host: str, port: int, user: str, password: str | None, sql: str) -> None:
    args = [mysql, "--local-infile=1", "-h", host, "-P", str(port), "-u", user, "--default-character-set=utf8mb4"]
    if password:
        args.append(f"--password={password}")
    subprocess.run(args, input=sql, text=True, encoding="utf-8", check=True)


def configure_logging() -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[
            logging.FileHandler(LOG_DIR / "mysql_import.log", encoding="utf-8"),
            logging.StreamHandler(),
        ],
    )


def main() -> None:
    configure_logging()
    parser = argparse.ArgumentParser(description="Import datacenter monitor raw TSV files into MySQL.")
    parser.add_argument("--mysql", default="mysql", help="mysql executable path")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=3306, type=int)
    parser.add_argument("--user", default="root")
    parser.add_argument("--password", default=None)
    parser.add_argument("--database", default="datacenter_monitor")
    args = parser.parse_args()

    files = {
        "host": WORK_DIR / "host_detail.tsv",
        "mod": WORK_DIR / "mod_detail.tsv",
        "disk": WORK_DIR / "disk_tsar.tsv",
        "pref": WORK_DIR / "pref_tsar.tsv",
    }
    logging.info("normalizing raw dat files for mysql import")
    normalize_tsv(RAW_DIR / "host_detail.dat", files["host"])
    normalize_tsv(RAW_DIR / "mod_detail.dat", files["mod"])
    normalize_tsv(RAW_DIR / "disk_tsar.dat", files["disk"])
    normalize_tsv(RAW_DIR / "pref_tsar.dat", files["pref"])

    schema_sql = (ROOT / "sql" / "schema.sql").read_text(encoding="utf-8")
    load_sql = build_load_sql(args.database, files)
    refresh_sql = (ROOT / "sql" / "refresh_summary.sql").read_text(encoding="utf-8").replace(
        "USE datacenter_monitor;", f"USE `{args.database}`;"
    )
    check_sql = (ROOT / "sql" / "quality_checks.sql").read_text(encoding="utf-8").replace(
        "USE datacenter_monitor;", f"USE `{args.database}`;"
    )
    logging.info("executing schema, load, summary refresh and quality checks")
    run_mysql(args.mysql, args.host, args.port, args.user, args.password, schema_sql + load_sql + refresh_sql + check_sql)
    logging.info("mysql import and summary refresh completed")
    print("MySQL import and summary refresh completed. See logs/mysql_import.log")


if __name__ == "__main__":
    main()
