/**
 * Restoring a whole large organisation (2026-12-08; migration
 * 20261208140000): rows are read into keyed temporary tables and each table is
 * restored by one statement, without a live update per row, under the
 * function's own statement_timeout instead of PostgREST's 8 s.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(
  join(process.cwd(), "supabase/migrations/20261208140000_restore_set_based.sql"),
  "utf8",
).replace(/--[^\n]*/g, "");
const body = sql.slice(sql.indexOf("AS $function$"), sql.lastIndexOf("$function$"));

describe("the set-based restore", () => {
  it("carries its own statement timeout, longer than PostgREST's 8 s and shorter than Cloudflare's 100 s", () => {
    expect(sql).toMatch(/SET statement_timeout TO '90s'/);
  });

  it("still checks the caller and the mode before writing anything", () => {
    const check = body.indexOf("Permission denied");
    const quiet = body.indexOf("set_config('agilefant.quiet', 'on', true)");
    const firstWrite = body.search(/\b(INSERT INTO|DELETE FROM|UPDATE) (public\.)?(work_items|backlogs|backlog_trees)\b/);
    expect(check).toBeGreaterThan(0);
    expect(body.indexOf("Invalid mode")).toBeLessThan(quiet);
    expect(check).toBeLessThan(quiet);
    expect(quiet).toBeLessThan(firstWrite);
  });

  it("writes quietly and sends one organization_restored message per organisation concerned", () => {
    expect(body).toMatch(/_was_quiet := coalesce\(current_setting\('agilefant\.quiet', true\), ''\)/);
    expect(body).toMatch(/set_config\('agilefant\.quiet', _was_quiet, true\)/);
    expect(body).toMatch(/_notify := ARRAY\[_org_id\] \|\| public\.realtime_tree_orgs\(_tree_ids\)/);
    expect(body).toMatch(/realtime\.send\([\s\S]*'organization_restored'[\s\S]*'org:' \|\| _o::text, true\)/);
    expect(body.match(/realtime\.send/g)).toHaveLength(1);
  });

  it("works on temporary tables dropped at commit", () => {
    for (const t of ["_rb_trees", "_rb_backlogs", "_rb_items", "_rs_trees", "_rs_backlogs", "_rs_items"]) {
      expect(body).toMatch(new RegExp(`CREATE TEMP TABLE ${t}\\b[^;]*ON COMMIT DROP`));
    }
  });

  it("leaves alone, in a merge, the rows that already hold the backup's values", () => {
    const updates = body.match(/ON CONFLICT \([^)]*\) DO UPDATE SET[^;]*;/g) ?? [];
    expect(updates).toHaveLength(8);
    for (const u of updates) expect(u).toMatch(/\bWHERE\b[\s\S]*IS DISTINCT FROM/);
    for (const t of ["work_items", "backlogs"]) {
      expect(body).toMatch(new RegExp(`UPDATE ${t} x SET parent_id[^;]*AND x\\.parent_id IS DISTINCT FROM`));
    }
  });

  it("does not test each inserted row against the id arrays", () => {
    const inserts = body.split(/(?=INSERT INTO )/).filter((s) => /^INSERT INTO (public\.)?(work_items|backlogs|backlog_trees|work_item_backlog_ranks|work_item_hyperlinks|label_assignments)\b/.test(s));
    expect(inserts.length).toBe(12);
    for (const s of inserts) {
      expect(s.slice(0, s.indexOf(";"))).not.toMatch(/= ANY\(_(work_item|backlog|tree)_ids\)/);
    }
  });
});
