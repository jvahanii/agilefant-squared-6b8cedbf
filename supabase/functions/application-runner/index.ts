// The way in for the program that writes applications on a superuser's own
// computer (see the migration 20261229120000_application_runs.sql). It has no
// sign-in, only a key that can do these three things, for its owner:
//
//   POST with X-Runner-Key: <key>
//     {"action": "claim"}                                   the next job, or null
//     {"action": "finish", "id", "status", "note"}          how a job it took went
//     {"action": "mark", "url"}                             the application is ready to send:
//                                                         its item to in progress, once
//
// The key is checked in the database functions, which keep only its hash. No
// CORS headers: no web page has business here.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const key = req.headers.get("X-Runner-Key") ?? "";
  if (!/^[0-9a-f]{64}$/.test(key)) return json({ error: "Unauthorized" }, 401);

  let body: { action?: unknown; id?: unknown; status?: unknown; note?: unknown; url?: unknown } | null = null;
  try {
    body = await req.json();
  } catch {
    // Answered below, with any other body that says nothing.
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const answer = (data: unknown, error: { code?: string; message: string } | null) => {
    if (!error) return json(data);
    if (error.code === "42501") return json({ error: "Unauthorized" }, 401);
    return json({ error: error.message }, error.code === "22023" ? 400 : 500);
  };

  if (body?.action === "claim") {
    const { data, error } = await admin.rpc("claim_application_run", { _key: key });
    return answer({ job: data ?? null }, error);
  }
  if (body?.action === "finish") {
    if (typeof body.id !== "string" || !UUID.test(body.id) || typeof body.status !== "string") {
      return json({ error: "finish needs an id and a status" }, 400);
    }
    const note = typeof body.note === "string" ? body.note : null;
    const { data, error } = await admin.rpc("finish_application_run", { _key: key, _id: body.id, _status: body.status, _note: note });
    return answer({ saved: data === true }, error);
  }
  if (body?.action === "mark") {
    if (typeof body.url !== "string") return json({ error: "mark needs the ad's url" }, 400);
    const { data, error } = await admin.rpc("mark_application_ready_to_send", { _key: key, _url: body.url });
    return answer({ result: data ?? "unknown" }, error);
  }
  return json({ error: "Unknown action" }, 400);
});
