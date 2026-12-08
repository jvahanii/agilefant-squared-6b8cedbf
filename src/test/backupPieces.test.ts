/**
 * Backups are written in pieces (20261208120000). Building the largest
 * organisation's backup as one value took more memory than the instance has:
 * PostgREST's 8 s limit cut the nightly call off from 2026-11-24, and building
 * it without that limit made the instance swap.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261208120000_backups_in_pieces.sql"), "utf8");
const code = sql.replace(/--[^\n]*/g, "");

/** The body of one function as the migration defines it. */
function body(name: string): string {
  const start = code.indexOf(`FUNCTION public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const open = code.indexOf("$function$", start) + "$function$".length;
  return code.slice(open, code.indexOf("$function$", open));
}

const TABLES = [
  "backlog_trees",
  "backlogs",
  "work_items",
  "work_item_backlog_ranks",
  "work_item_board_ranks",
  "work_item_hyperlinks",
  "work_item_team_assignments",
  "labels",
  "label_assignments",
  "backlog_statuses",
];

describe("backups in pieces", () => {
  it("never build a whole organisation in one value", () => {
    const create = body("create_organization_backup");
    expect(create).toContain("public.write_organization_backup_parts(_id, _org_id)");
    expect(create).not.toMatch(/jsonb_agg|build_organization_snapshot/);
    expect(code).toContain("DROP FUNCTION IF EXISTS public.build_organization_snapshot(uuid);");

    const write = body("write_organization_backup_parts");
    expect(write).not.toContain("jsonb_agg");
    // One pass over each table, a piece every 1,000 rows, and the rest at the end.
    expect(write).toContain("FOR _rec IN EXECUTE _sql USING _org_id LOOP");
    expect(write).toContain("IF cardinality(_buf) = 1000 THEN");
    expect(write).toContain("IF cardinality(_buf) > 0 THEN");
    for (const table of TABLES) expect(write).toContain(`'${table}'`);
  });

  it("are still asked for by the same callers with the same permission check", () => {
    const create = body("create_organization_backup");
    expect(code).toContain(
      "FUNCTION public.create_organization_backup(_org_id uuid, _kind text DEFAULT 'auto'::text, _note text DEFAULT NULL::text)",
    );
    expect(create).toContain("auth.role() = 'service_role'");
    expect(create).toContain("(auth.jwt() IS NULL AND session_user <> 'authenticator')");
    expect(create).toContain("has_org_role(_caller, _org_id, 'owner'::app_role)");
    expect(create).toContain("has_org_role(_caller, _org_id, 'admin'::app_role)");
    expect(create).toContain("is_superuser(_caller)");
    expect(create).toContain("RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501'");
    // The list still shows a size.
    expect(create).toContain("UPDATE public.organization_backups SET size_bytes");
  });

  it("are restored by reading the pieces, and older backups still restore", () => {
    const restore = body("restore_organization_backup");
    expect(restore).not.toContain("_snap");
    expect(restore).not.toContain("snapshot");
    expect(restore.match(/public\.organization_backup_rows\(_backup_id, '[a-z_]+'\)/g)).toHaveLength(28);
    expect(restore.match(/public\.organization_backup_has\(_backup_id, 'backlog_statuses'\)/g)).toHaveLength(2);

    const rows = body("organization_backup_rows");
    // An older backup holds arrays in snapshot; a newer one holds pieces.
    expect(rows).toContain("jsonb_array_elements(b.snapshot -> _part)");
    expect(rows).toContain("jsonb_array_elements(p.data)");
    // Plain SQL, so a reader streams the rows instead of gathering them first.
    const header = code.slice(code.indexOf("FUNCTION public.organization_backup_rows("), code.indexOf("$function$", code.indexOf("FUNCTION public.organization_backup_rows(")));
    expect(header).toContain("LANGUAGE sql");
    expect(header).toContain("STABLE");
    expect(header).not.toMatch(/SECURITY DEFINER|SET search_path|STRICT/);
  });

  it("keep the pieces out of everyone's reach but the backup functions'", () => {
    expect(code).toContain("REFERENCES public.organization_backups(id) ON DELETE CASCADE");
    expect(code).toContain("ALTER TABLE public.organization_backup_parts ENABLE ROW LEVEL SECURITY;");
    expect(code).toContain("REVOKE ALL ON public.organization_backup_parts FROM PUBLIC, anon, authenticated, service_role;");
    for (const fn of [
      "write_organization_backup_parts(uuid, uuid)",
      "organization_backup_rows(uuid, text)",
      "organization_backup_has(uuid, text)",
    ]) {
      expect(code).toContain(`REVOKE EXECUTE ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated, service_role;`);
    }
  });
});
