// ReadR admin function: list / create / delete users and reset passwords.
// Deploy in Supabase > Edge Functions > Deploy a new function > Via editor, name it "admin-users".
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const DOMAIN = "example.com"; // usernames become username@example.com (reserved domain, no mail is ever sent)
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Who is calling, and are they an admin?
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ error: "Not logged in" }, 401);
  const { data: me } = await admin.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) return json({ error: "Admins only" }, 403);

  const body = await req.json().catch(() => ({}));
  const username = String(body.username || "").trim().toLowerCase();
  try {
    switch (body.action) {
      case "list": {
        const { data: profiles } = await admin.from("profiles")
          .select("id, username, display_name, is_admin, start_level, created_at").order("created_at");
        const { data: logs } = await admin.from("reading_log").select("user_id");
        const { data: words } = await admin.from("word_stats").select("user_id, known, taps");
        const stats: Record<string, { stories: number; learning: number }> = {};
        for (const p of profiles || []) stats[p.id] = { stories: 0, learning: 0 };
        for (const l of logs || []) if (stats[l.user_id]) stats[l.user_id].stories++;
        for (const w of words || []) if (stats[w.user_id] && w.taps > 0 && !w.known) stats[w.user_id].learning++;
        return json({ users: (profiles || []).map((p) => ({ ...p, ...stats[p.id] })) });
      }
      case "create": {
        if (!/^[a-z0-9_.-]{2,30}$/.test(username)) return json({ error: "Username: 2-30 letters/numbers" }, 400);
        if (!body.password || String(body.password).length < 6) return json({ error: "Password: at least 6 characters" }, 400);
        const { data, error } = await admin.auth.admin.createUser({
          email: `${username}@${DOMAIN}`, password: body.password, email_confirm: true,
          user_metadata: { display_name: body.display_name || username, start_level: Number(body.start_level) || 1 },
        });
        if (error) throw error;
        if (body.is_admin) await admin.from("profiles").update({ is_admin: true }).eq("id", data.user!.id);
        return json({ ok: true });
      }
      case "reset": {
        if (!body.password || String(body.password).length < 6) return json({ error: "Password: at least 6 characters" }, 400);
        const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.password });
        if (error) throw error;
        return json({ ok: true });
      }
      case "delete": {
        if (body.id === user.id) return json({ error: "You can't delete yourself" }, 400);
        const { error } = await admin.auth.admin.deleteUser(body.id);
        if (error) throw error;
        return json({ ok: true });
      }
      case "reset_progress": {
        await admin.from("word_stats").delete().eq("user_id", body.id);
        await admin.from("reading_log").delete().eq("user_id", body.id);
        return json({ ok: true });
      }
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
