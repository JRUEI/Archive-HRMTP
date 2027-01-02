#!/usr/bin/env python3
"""Pre-deploy site verification script for JRUEI/Archive-HRMTP (harumatope-wiki).

Zero external dependencies (Python 3 standard library only).
Runs 6 hard gates locally and in GitHub Actions before uploading/deploying `out/`:
  1. Syntax & data integrity (HTML structure, JSON data, episodes, JS syntax)
  2. Relative / internal links (no broken href/src inside out/)
  3. Search-engine opt-out (noindex meta tag on every exported HTML page)
  4. Local path leak prevention (no Windows/macOS local paths or file:///)
  5. Clean publish artifact (no internal dirs in out/, deploy.yml uploads ./out only)
  6. Disallow Claude/Anthropic Co-Authored-By trailers in recent commits
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from typing import Iterable, List, Optional, Tuple
from urllib.parse import unquote


DEFAULT_BASE_PATH = "/Archive-HRMTP"
DEFAULT_COMMIT_COUNT = 20

REQUIRED_HTML_TOKENS = (
    "<!doctype html>",
    "<html",
    "</html>",
    "<head",
    "</head>",
    "<body",
    "</body>",
)

IGNORED_LINK_PREFIXES = (
    "http://",
    "https://",
    "//",
    "mailto:",
    "tel:",
    "javascript:",
    "data:",
    "blob:",
)

LEAK_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    (r"E:\Documents\AI_Project", re.compile(r"E:\\{1,2}Documents\\{1,2}AI_Project", re.IGNORECASE)),
    ("/Users/jonathan_mac_mini/", re.compile(r"/Users/jonathan_mac_mini/")),
    ("file:///", re.compile(r"file:///", re.IGNORECASE)),
)

TEXT_SCAN_EXTENSIONS = {".html", ".js", ".css", ".json"}
FORBIDDEN_OUT_DIRS = {"scripts", "tools", "docs", ".git", ".github"}

CO_AUTHOR_PATTERN = re.compile(r"Co-Authored-By:.*(claude|anthropic)", re.IGNORECASE)
NOINDEX_WORD_PATTERN = re.compile(r"\bnoindex\b", re.IGNORECASE)


class SiteHTMLParser(HTMLParser):
    """Collects href/src attributes and meta tags from an HTML document."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.refs: List[Tuple[str, str, str]] = []
        self.robots_contents: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        tag_lower = tag.lower()
        attr_map = {}
        for k, v in attrs:
            key = k.lower()
            if v is not None:
                attr_map[key] = v
                if key in ("href", "src"):
                    self.refs.append((tag_lower, key, v))
        if tag_lower == "meta":
            name = attr_map.get("name", "").strip().lower()
            content = attr_map.get("content", "")
            if name == "robots":
                self.robots_contents.append(content)


def normalize_base_path(base_path: str) -> str:
    cleaned = base_path.strip()
    if not cleaned or cleaned == "/":
        return ""
    if not cleaned.startswith("/"):
        cleaned = "/" + cleaned
    return cleaned.rstrip("/")


def run_node_check(js_file: Path) -> Optional[str]:
    proc = subprocess.run(
        ["node", "--check", str(js_file)],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout).strip().splitlines()
        detail = err[0] if err else f"exit code {proc.returncode}"
        return f"{js_file}: {detail}"
    return None


def check_gate_1_integrity(
    repo_root: Path,
    out_dir: Path,
    stats_json: Path,
    html_files: List[Path],
) -> Tuple[List[str], str]:
    errors: List[str] = []

    # 1a. out/ exists and is non-empty
    if not out_dir.is_dir():
        return [f"發布目錄不存在：{out_dir}"], "out/ missing"
    if not any(out_dir.rglob("*")):
        return [f"發布目錄為空：{out_dir}"], "out/ empty"
    if not html_files:
        return [f"發布目錄中找不到任何 .html 檔：{out_dir}"], "0 HTML files"

    # 1b. HTML non-empty & basic structural tags
    for html_file in html_files:
        rel = html_file.relative_to(out_dir)
        size = html_file.stat().st_size
        if size == 0:
            errors.append(f"HTML 檔案為空：{rel}")
            continue
        text = html_file.read_text(encoding="utf-8", errors="replace")
        if not text.strip():
            errors.append(f"HTML 檔案僅含空白：{rel}")
            continue
        lower = text.lower()
        missing = [tok for tok in REQUIRED_HTML_TOKENS if tok not in lower]
        if missing:
            errors.append(f"HTML 結構不完整 ({rel})：缺少 {', '.join(missing)}")

    # 1c. Core JSON integrity (content/stats.json + content/glossary.json + out/**/*.json)
    json_checked = 0
    if not stats_json.is_file():
        errors.append(f"核心數據檔不存在：{stats_json}")
    else:
        json_checked += 1
        raw = stats_json.read_text(encoding="utf-8")
        if not raw.strip():
            errors.append(f"核心數據檔為空：{stats_json}")
        else:
            try:
                stats_data = json.loads(raw)
            except json.JSONDecodeError as exc:
                errors.append(f"stats.json 無法解析：{exc}")
            else:
                if not isinstance(stats_data, dict):
                    errors.append("stats.json 頂層必須是 JSON 物件")
                else:
                    episodes = stats_data.get("episodes")
                    snapshots = stats_data.get("snapshots")
                    if not isinstance(episodes, list) or len(episodes) == 0:
                        errors.append("stats.json 的 episodes 必須為非空陣列（防止空資料覆蓋）")
                    if not isinstance(snapshots, list) or len(snapshots) == 0:
                        errors.append("stats.json 的 snapshots 必須為非空陣列（防止空資料覆蓋）")

    glossary_json = repo_root / "content" / "glossary.json"
    if glossary_json.is_file():
        json_checked += 1
        raw = glossary_json.read_text(encoding="utf-8")
        if not raw.strip():
            errors.append(f"JSON 檔案為空：{glossary_json}")
        else:
            try:
                parsed = json.loads(raw)
                if not parsed:
                    errors.append(f"JSON 檔案內容為空：{glossary_json}")
            except json.JSONDecodeError as exc:
                errors.append(f"content/glossary.json 無法解析：{exc}")

    out_json_files = sorted(out_dir.rglob("*.json"))
    for jf in out_json_files:
        json_checked += 1
        rel = jf.relative_to(out_dir)
        raw = jf.read_text(encoding="utf-8", errors="replace")
        if not raw.strip():
            errors.append(f"發布目錄 JSON 為空：{rel}")
            continue
        try:
            parsed = json.loads(raw)
            if parsed is None or (isinstance(parsed, (dict, list)) and len(parsed) == 0):
                errors.append(f"發布目錄 JSON 內容為空：{rel}")
        except json.JSONDecodeError as exc:
            errors.append(f"發布目錄 JSON 無法解析 ({rel})：{exc}")

    # 1d. Episodes & key pages completeness
    episodes_dir = repo_root / "content" / "episodes"
    ep_files = sorted(episodes_dir.glob("ep*.md")) if episodes_dir.is_dir() else []
    if not ep_files:
        errors.append(f"找不到任何集數檔：{episodes_dir}/ep*.md")
    else:
        for ep_md in ep_files:
            ep_id = ep_md.stem
            ep_html = out_dir / "episodes" / ep_id / "index.html"
            if not ep_html.is_file() or ep_html.stat().st_size == 0:
                errors.append(f"集數頁缺失或為空：episodes/{ep_id}/index.html（對應 {ep_md.name}）")

    for required_rel in ("index.html", "stats/index.html"):
        req_path = out_dir / required_rel
        if not req_path.is_file() or req_path.stat().st_size == 0:
            errors.append(f"核心頁面缺失或為空：{required_rel}")

    # 1e. JS syntax check via `node --check`
    out_js_files = sorted(out_dir.rglob("*.js"))
    scripts_dir = repo_root / "scripts"
    script_mjs_files = sorted(scripts_dir.glob("*.mjs")) if scripts_dir.is_dir() else []
    js_targets = out_js_files + script_mjs_files

    if js_targets:
        max_workers = min(8, os.cpu_count() or 4)
        with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
            for err in pool.map(run_node_check, js_targets):
                if err:
                    errors.append(f"JS 語法檢查失敗：{err}")

    summary = (
        f"HTML={len(html_files)}, episodes={len(ep_files)}, "
        f"JSON={json_checked}, JS={len(out_js_files)}+{len(script_mjs_files)} mjs"
    )
    return errors, summary


def resolve_internal_ref(
    raw_value: str,
    html_file: Path,
    out_root: Path,
    base_path: str,
) -> Tuple[Optional[Path], Optional[str]]:
    """Resolves an href/src attribute to an expected path inside out_root.

    Returns (None, None) when the link should be skipped (external, anchor, template).
    Returns (expected_path, None) when valid; or (None, error_reason) when invalid.
    """
    value = raw_value.strip()
    if not value:
        return None, None
    lower = value.lower()
    if lower.startswith(IGNORED_LINK_PREFIXES) or value.startswith("#"):
        return None, None
    if "${" in value or "{{" in value:
        return None, None

    # Strip fragment and query string
    path_part = value.split("#", 1)[0].split("?", 1)[0]
    if not path_part:
        return None, None

    decoded = unquote(path_part)
    is_dir_hint = decoded.endswith("/")

    if decoded.startswith("/"):
        if base_path and (decoded == base_path or decoded.startswith(base_path + "/")):
            rel = decoded[len(base_path):].lstrip("/")
            if decoded == base_path:
                is_dir_hint = True
        else:
            rel = decoded.lstrip("/")
        candidate = (out_root / rel).resolve()
    else:
        candidate = (html_file.parent / decoded).resolve()

    # Ensure resolved path stays inside out_root
    try:
        candidate.relative_to(out_root)
    except ValueError:
        return None, f"路徑跳脫發布目錄：{raw_value}"

    if is_dir_hint or candidate == out_root:
        target = candidate / "index.html"
        if target.is_file():
            return target, None
        return None, f"目標目錄頁不存在：{target.relative_to(out_root)}"

    if candidate.is_file():
        return candidate, None
    if candidate.is_dir() and (candidate / "index.html").is_file():
        return candidate / "index.html", None

    return None, f"目標檔案不存在：{candidate.relative_to(out_root)}"


def check_gate_2_links(
    out_dir: Path,
    html_files: List[Path],
    base_path: str,
) -> Tuple[List[str], str]:
    errors: List[str] = []
    out_root = out_dir.resolve()
    checked_links = 0
    unique_targets = set()

    for html_file in html_files:
        parser = SiteHTMLParser()
        parser.feed(html_file.read_text(encoding="utf-8", errors="replace"))
        rel_html = html_file.relative_to(out_dir)

        for tag, attr, val in parser.refs:
            target, err = resolve_internal_ref(val, html_file, out_root, base_path)
            if err is not None:
                errors.append(f"{rel_html} <{tag} {attr}=\"{val}\"> -> {err}")
            elif target is not None:
                checked_links += 1
                unique_targets.add(target)

    summary = f"checked={checked_links} internal refs, unique_targets={len(unique_targets)}"
    return errors, summary


def check_gate_3_noindex(
    out_dir: Path,
    html_files: List[Path],
) -> Tuple[List[str], str]:
    errors: List[str] = []
    passed = 0

    for html_file in html_files:
        rel = html_file.relative_to(out_dir)
        parser = SiteHTMLParser()
        parser.feed(html_file.read_text(encoding="utf-8", errors="replace"))
        has_noindex = any(NOINDEX_WORD_PATTERN.search(c) for c in parser.robots_contents)
        if has_noindex:
            passed += 1
        else:
            errors.append(f"缺少 <meta name=\"robots\" content=\"noindex...\">：{rel}")

    summary = f"{passed}/{len(html_files)} HTML pages have noindex"
    return errors, summary


def check_gate_4_local_paths(out_dir: Path) -> Tuple[List[str], str]:
    errors: List[str] = []
    scanned = 0

    for path in sorted(out_dir.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in TEXT_SCAN_EXTENSIONS:
            continue
        scanned += 1
        rel = path.relative_to(out_dir)
        content = path.read_text(encoding="utf-8", errors="replace")
        for label, pattern in LEAK_PATTERNS:
            match = pattern.search(content)
            if match:
                line_no = content.count("\n", 0, match.start()) + 1
                errors.append(f"偵測到本機路徑外洩 ({label})：{rel}:{line_no}")

    summary = f"scanned={scanned} text files (.html/.js/.css/.json)"
    return errors, summary


def check_workflow_upload_path(workflow_path: Path) -> List[str]:
    if not workflow_path.is_file():
        return [f"找不到部署設定檔：{workflow_path}"]

    lines = workflow_path.read_text(encoding="utf-8").splitlines()
    found_upload = False
    upload_paths: List[str] = []

    i = 0
    while i < len(lines):
        line = lines[i]
        if "actions/upload-pages-artifact" in line and not line.lstrip().startswith("#"):
            found_upload = True
            step_indent = len(line) - len(line.lstrip())
            j = i + 1
            in_with = False
            with_indent = -1
            while j < len(lines):
                nxt = lines[j]
                stripped = nxt.strip()
                if not stripped or stripped.startswith("#"):
                    j += 1
                    continue
                indent = len(nxt) - len(nxt.lstrip())
                if indent < step_indent or (indent == step_indent and stripped.startswith("-")):
                    break
                if stripped == "with:" or stripped.startswith("with:"):
                    in_with = True
                    with_indent = indent
                elif in_with:
                    if indent <= with_indent:
                        in_with = False
                    else:
                        m = re.match(r"^path\s*:\s*(.+)$", stripped)
                        if m:
                            val = m.group(1).strip().strip("'\"")
                            upload_paths.append(val)
                j += 1
            i = j
        else:
            i += 1

    errors: List[str] = []
    if not found_upload:
        errors.append(f"{workflow_path.name} 未找到 actions/upload-pages-artifact 步驟")
    elif not upload_paths:
        errors.append(f"{workflow_path.name} 的 upload-pages-artifact 未指定 path（不可上傳 repo 根目錄）")
    else:
        for p in upload_paths:
            if p not in ("./out", "out"):
                errors.append(
                    f"{workflow_path.name} 的 upload-pages-artifact path 為 '{p}'，必須僅上傳 './out'"
                )
    return errors


def check_gate_5_clean_output(out_dir: Path, workflow_path: Path) -> Tuple[List[str], str]:
    errors: List[str] = []
    checked_dirs = 0

    for path in sorted(out_dir.rglob("*")):
        if path.is_dir():
            checked_dirs += 1
            if path.name in FORBIDDEN_OUT_DIRS:
                rel = path.relative_to(out_dir)
                errors.append(f"發布目錄包含禁止的內部目錄：{rel}/")

    errors.extend(check_workflow_upload_path(workflow_path))
    summary = f"checked={checked_dirs} dirs in out/, deploy.yml upload path=./out"
    return errors, summary


def check_gate_6_no_coauthor(
    repo_root: Path,
    commit_count: int,
    commit_log_file: Optional[Path] = None,
) -> Tuple[List[str], str]:
    errors: List[str] = []

    if commit_log_file is not None:
        if not commit_log_file.is_file():
            return [f"找不到指定的 commit log 檔：{commit_log_file}"], "log file missing"
        text = commit_log_file.read_text(encoding="utf-8", errors="replace")
        for match in CO_AUTHOR_PATTERN.finditer(text):
            errors.append(f"commit 訊息含禁止的 Co-Authored-By：{match.group(0).strip()}")
        return errors, f"checked commit log file ({commit_log_file.name})"

    proc = subprocess.run(
        ["git", "-C", str(repo_root), "log", f"-n{commit_count}", "--format=%H%x1f%s%x1f%B%x1e"],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip()
        return [f"無法讀取 git log：{detail}"], "git log error"

    records = [r for r in proc.stdout.split("\x1e") if r.strip()]
    for rec in records:
        parts = rec.split("\x1f", 2)
        if len(parts) < 3:
            continue
        sha, subject, body = parts[0].strip(), parts[1].strip(), parts[2]
        match = CO_AUTHOR_PATTERN.search(body)
        if match:
            errors.append(
                f"commit {sha[:8]} ({subject}) 含禁止的 Co-Authored-By：{match.group(0).strip()}"
            )

    summary = f"checked={len(records)} recent commits"
    return errors, summary


def parse_args(argv: Optional[Iterable[str]] = None) -> argparse.Namespace:
    repo_default = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Pre-deploy site verification checks for JRUEI/Archive-HRMTP."
    )
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=repo_default,
        help="Repository root directory (default: parent of scripts/).",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Static export directory to inspect (default: <repo-root>/out).",
    )
    parser.add_argument(
        "--base-path",
        default=DEFAULT_BASE_PATH,
        help=f"Site basePath prefix (default: {DEFAULT_BASE_PATH}).",
    )
    parser.add_argument(
        "--stats-json",
        type=Path,
        default=None,
        help="Path to stats.json (default: <repo-root>/content/stats.json).",
    )
    parser.add_argument(
        "--workflow",
        type=Path,
        default=None,
        help="Path to deploy workflow YAML (default: <repo-root>/.github/workflows/deploy.yml).",
    )
    parser.add_argument(
        "--commit-count",
        type=int,
        default=DEFAULT_COMMIT_COUNT,
        help=f"Number of recent commits to check for Co-Authored-By (default: {DEFAULT_COMMIT_COUNT}).",
    )
    parser.add_argument(
        "--commit-log-file",
        type=Path,
        default=None,
        help="Optional text file of commit messages to scan instead of git log (for testing).",
    )
    return parser.parse_args(list(argv) if argv is not None else None)


def main(argv: Optional[Iterable[str]] = None) -> int:
    args = parse_args(argv)
    repo_root = args.repo_root.resolve()
    out_dir = (args.out_dir if args.out_dir is not None else repo_root / "out").resolve()
    stats_json = (
        args.stats_json if args.stats_json is not None else repo_root / "content" / "stats.json"
    ).resolve()
    workflow_path = (
        args.workflow
        if args.workflow is not None
        else repo_root / ".github" / "workflows" / "deploy.yml"
    ).resolve()
    base_path = normalize_base_path(args.base_path)

    html_files = sorted(out_dir.rglob("*.html")) if out_dir.is_dir() else []

    gates = [
        ("1. 語法與資料完整性", check_gate_1_integrity(repo_root, out_dir, stats_json, html_files)),
        ("2. 相對路徑無死連結", check_gate_2_links(out_dir, html_files, base_path) if html_files else (["無 HTML 可掃描"], "skipped")),
        ("3. 防搜尋 noindex", check_gate_3_noindex(out_dir, html_files) if html_files else (["無 HTML 可掃描"], "skipped")),
        ("4. 防本機路徑外洩", check_gate_4_local_paths(out_dir) if out_dir.is_dir() else (["out/ 不存在"], "skipped")),
        ("5. 發布產物乾淨", check_gate_5_clean_output(out_dir, workflow_path) if out_dir.is_dir() else (["out/ 不存在"], "skipped")),
        ("6. 禁止 Claude Co-Authored-By", check_gate_6_no_coauthor(repo_root, args.commit_count, args.commit_log_file)),
    ]

    total_errors = 0
    print(f"=== Site Pre-Deploy Check ({out_dir}, basePath={base_path or '/'}) ===")
    for name, (errs, summary) in gates:
        if errs:
            total_errors += len(errs)
            print(f"[FAIL] {name} — {summary} ({len(errs)} error(s))")
            for err in errs[:20]:
                print(f"       - {err}")
            if len(errs) > 20:
                print(f"       ... and {len(errs) - 20} more error(s)")
        else:
            print(f"[PASS] {name} — {summary}")

    if total_errors > 0:
        print(f"=== FAILED: {total_errors} error(s) found. Blocking upload/deploy. ===")
        return 1

    print("=== ALL 6 GATES PASSED ===")
    return 0


if __name__ == "__main__":
    sys.exit(main())
