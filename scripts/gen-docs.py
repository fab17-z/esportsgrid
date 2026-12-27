#!/usr/bin/env python3
"""Regenerates docs/DATABASE_SCHEMA.md (from the live database) and the endpoint index in docs/API_ENDPOINTS.md (from source).
Usage: DATABASE_URL=postgresql://... python3 scripts/gen-docs.py"""
import os, re, subprocess, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
url = os.environ["DATABASE_URL"]
def q(sql): return [l.split("\t") for l in subprocess.check_output(["psql", url, "-At", "-F", "\t", "-c", sql], text=True).splitlines() if l]

tables = [r[0] for r in q("select tablename from pg_tables where schemaname='public' order by 1")]
out = ["# Database schema\n", "PostgreSQL, managed with Drizzle ORM. Source of truth: `server/src/db/schema.ts`; applied migrations: `server/drizzle/*.sql`. Run `npm run generate` after editing the schema, then `npm run migrate`. **This file is generated** from the migrated database by `scripts/gen-docs.py`; do not edit it by hand.\n",
       "Conventions: UUID primary keys, `created_at`/`updated_at` timestamptz, soft deletion (`deleted_at`) on users, game accounts, organizations and tournaments, explicit foreign-key delete behaviour, enums for statuses. Row level security is enabled on every table with no policies (see SECURITY.md).\n",
       f"**{len(tables)} tables.**\n"]
enums = q("select t.typname, string_agg(e.enumlabel, ', ' order by e.enumsortorder) from pg_type t join pg_enum e on e.enumtypid=t.oid group by 1 order by 1")
out.append("## Enums\n\n| Enum | Values |\n|---|---|")
out += [f"| `{n}` | {v} |" for n, v in enums]
out.append("\n## Tables\n")
for t in tables:
    out.append(f"### `{t}`\n\n| Column | Type | Null | Default |\n|---|---|---|---|")
    for c, ty, nl, d in q(f"select column_name, case when data_type='USER-DEFINED' then udt_name when data_type='ARRAY' then udt_name else data_type end, is_nullable, coalesce(column_default,'') from information_schema.columns where table_schema='public' and table_name='{t}' order by ordinal_position"):
        out.append(f"| {c} | {ty} | {'yes' if nl=='YES' else 'no'} | {d.replace('|','\\|')} |")
    cons = q(f"select contype, replace(pg_get_constraintdef(oid), E'\\n', ' ') from pg_constraint where conrelid='public.{t}'::regclass order by contype desc, 2")
    names = {"p": "PRIMARY KEY", "f": "FOREIGN KEY", "u": "UNIQUE", "c": "CHECK"}
    if cons:
        out.append("\nConstraints:\n")
        out += [f"- {names.get(k,k)}: `{d}`" for k, d in cons]
    idx = q(f"select indexdef from pg_indexes where schemaname='public' and tablename='{t}' and indexname not in (select conname from pg_constraint where conrelid='public.{t}'::regclass) order by 1")
    if idx:
        out.append("\nIndexes:\n")
        out += [f"- `{i[0].replace('public.','')}`" for i in idx]
    out.append("")
(root / "docs/DATABASE_SCHEMA.md").write_text("\n".join(out))

# ---- endpoint index from source ----
srv = root / "server/src"
app = (srv / "app.ts").read_text()
mounts = []
for m in re.finditer(r'api\.use\("([^"]+)",\s*(\w+)\)', app): mounts.append((m.group(1), m.group(2)))
for m in re.finditer(r'app\.(get|post)\("(/health)"', app): pass
rows = []
for prefix, var in mounts:
    for f in (srv / "modules").glob("*.ts"):
        src = f.read_text()
        if not re.search(rf'export const {var}\b', src): continue
        for r in re.finditer(rf'\b{var}\.(get|post|put|patch|delete)\(\s*(?:"([^"]*)"|`([^`]*)`)(.{{0,160}})', src, re.S):
            path = r.group(2) or r.group(3)
            head = r.group(4)
            perm = re.search(r'requirePermission\("([^"]+)"\)', head)
            ru = re.search(rf'{var}\.use\(requirePermission\("([^"]+)"\)\)', src)
            if not perm and ru: perm = ru
            if "requireAuth" not in head and re.search(rf'{var}\.use\(requireAuth\)', src): head += " requireAuth"
            acc = "`" + perm.group(1) + "`" if perm else ("Auth" if "requireAuth" in head else "see handler")
            rows.append((prefix.rstrip("/") + (path if path != "/" else ""), r.group(1).upper(), acc, f.name))
        for r in re.finditer(rf'for \(const \[action[^\]]*\] of \[((?:(?!as const).)+?)\] as const\) \{{\s*{var}\.(post)\(\s*`([^`]*)`(.{{0,120}})', src, re.S):
            acts = re.findall(r'\["(\w+)"', r.group(1))
            tail = r.group(4); pm = re.search(r'requirePermission\("([^"]+)"\)', tail)
            acc2 = "`" + pm.group(1) + "`" if pm else ("Auth" if "requireAuth" in tail or re.search(rf'{var}\.use\(requireAuth\)', src) else "see handler")
            for a in acts: rows.append((prefix.rstrip("/") + r.group(3).replace("${action}", a), "POST", acc2, f.name))
seen = set(); lines = ["# Endpoint index\n", "Generated from the route files by `scripts/gen-docs.py`. Base path `/api/v1`. **Access** shows what the route declares itself: `Auth` = signed-in user, a backticked name = RBAC permission, `see handler` = public or a router-level/ownership rule (see the module and [API_DOCUMENTATION.md](API_DOCUMENTATION.md)).\n", "| Method | Path | Access | Module |", "|---|---|---|---|"]
for p, m, a, f in sorted(rows):
    if (p, m) in seen or "${" in p: continue
    seen.add((p, m)); lines.append(f"| {m} | `{p}` | {a} | {f} |")
lines.append(f"\n{len(seen)} routes.")
(root / "docs/API_ENDPOINTS.md").write_text("\n".join(lines) + "\n")
print(f"{len(tables)} tables, {len(seen)} routes")
