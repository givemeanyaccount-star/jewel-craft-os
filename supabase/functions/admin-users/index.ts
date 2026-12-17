import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) return json({ error: "Missing authorization" }, 401);

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) return json({ error: "Invalid session" }, 401);

    const admin = createClient(url, serviceKey);

    const { data: roleRows, error: roleErr } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id);
    if (roleErr) return json({ error: roleErr.message }, 500);
    if (!(roleRows ?? []).some((r) => r.role === "admin")) {
      return json({ error: "Admin role required" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    if (action === "list") {
      const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (error) return json({ error: error.message }, 500);
      return json({
        users: data.users.map((u) => ({
          id: u.id,
          email: u.email,
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at,
          email_confirmed_at: u.email_confirmed_at ?? null,
        })),
      });
    }

    if (action === "create") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const username = String(body.username ?? "").trim();
      const fullName = String(body.full_name ?? "").trim();
      const phone = String(body.phone ?? "").trim();
      const roles: string[] = Array.isArray(body.roles) ? body.roles : [];
      const redirectTo = String(body.redirect_to ?? "");
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return json({ error: "A valid email is required" }, 400);
      }
      if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
        return json({ error: "Username must be 3-30 characters (letters, numbers, . _ -)" }, 400);
      }
      if (fullName.length > 255 || phone.length > 40) {
        return json({ error: "Name or phone too long" }, 400);
      }

      const { data: existing } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", username)
        .maybeSingle();
      if (existing) return json({ error: "That username is already taken" }, 400);

      const { data: created, error: createErr } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName, phone, username, invited_roles: roles },
        redirectTo: redirectTo || undefined,
      });
      if (createErr || !created?.user) return json({ error: createErr?.message ?? "Create failed" }, 400);

      const newId = created.user.id;
      await admin.from("profiles").upsert({ id: newId, full_name: fullName, phone, username });
      if (roles.length > 0) {
        await admin.from("user_roles").delete().eq("user_id", newId);
        await admin
          .from("user_roles")
          .insert(roles.map((role) => ({ user_id: newId, role })));
      }
      await admin.from("audit_logs").insert({
        actor_id: userData.user.id,
        actor_email: userData.user.email ?? null,
        action: "user_invited",
        target_user_id: newId,
        target_email: email,
        details: { username, roles },
      });
      return json({ id: newId, email, username });
    }
    if (action === "update") {
      const targetId = String(body.user_id ?? "");
      if (!targetId) return json({ error: "user_id is required" }, 400);
      const email = String(body.email ?? "").trim().toLowerCase();
      const username = String(body.username ?? "").trim();
      const fullName = String(body.full_name ?? "").trim();
      const phone = String(body.phone ?? "").trim();
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return json({ error: "A valid email is required" }, 400);
      }
      if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
        return json({ error: "Username must be 3-30 characters (letters, numbers, . _ -)" }, 400);
      }
      if (fullName.length > 255 || phone.length > 40) {
        return json({ error: "Name or phone too long" }, 400);
      }

      const { data: clash } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", username)
        .neq("id", targetId)
        .maybeSingle();
      if (clash) return json({ error: "That username is already taken" }, 400);

      const { data: before } = await admin.auth.admin.getUserById(targetId);
      if (!before?.user) return json({ error: "User not found" }, 404);

      if ((before.user.email ?? "").toLowerCase() !== email) {
        const { error: emailErr } = await admin.auth.admin.updateUserById(targetId, {
          email,
          email_confirm: true,
        });
        if (emailErr) return json({ error: emailErr.message }, 400);
      }

      const { error: profErr } = await admin
        .from("profiles")
        .upsert({ id: targetId, full_name: fullName, phone, username });
      if (profErr) return json({ error: profErr.message }, 400);

      await admin.from("audit_logs").insert({
        actor_id: userData.user.id,
        actor_email: userData.user.email ?? null,
        action: "user_updated",
        target_user_id: targetId,
        target_email: email,
        details: {
          previous_email: before.user.email ?? null,
          username,
          full_name: fullName,
          phone,
        },
      });
      return json({ ok: true });
    }




    if (action === "resend_invite") {
      const targetId = String(body.user_id ?? "");
      const redirectTo = String(body.redirect_to ?? "") || undefined;
      const { data: t } = await admin.auth.admin.getUserById(targetId);
      if (!t?.user?.email) return json({ error: "User not found" }, 404);
      const email = t.user.email;
      let sendErr: { message: string } | null = null;
      if (!t.user.email_confirmed_at) {
        const r = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
        sendErr = r.error;
      }
      if (t.user.email_confirmed_at || sendErr) {
        // Already confirmed (or invite refused): send a password-reset link instead.
        const r = await userClient.auth.resetPasswordForEmail(email, { redirectTo });
        sendErr = r.error;
      }
      if (sendErr) return json({ error: sendErr.message }, 400);
      await admin.from("audit_logs").insert({
        actor_id: userData.user.id, actor_email: userData.user.email ?? null,
        action: "user_invited", target_user_id: targetId, target_email: email,
        details: { resent: true },
      });
      return json({ ok: true });
    }

    if (action === "set_password") {
      const targetId = String(body.user_id ?? "");
      const password = String(body.password ?? "");
      if (password.length < 8 || password.length > 72) {
        return json({ error: "Password must be 8-72 characters" }, 400);
      }
      const { data: t, error: uErr } = await admin.auth.admin.updateUserById(targetId, {
        password, email_confirm: true,
      });
      if (uErr) {
        const msg = /weak|guess/i.test(uErr.message)
          ? "That password is too common — choose a less common one" : uErr.message;
        return json({ error: msg }, 400);
      }
      await admin.from("audit_logs").insert({
        actor_id: userData.user.id, actor_email: userData.user.email ?? null,
        action: "password_set", target_user_id: targetId, target_email: t.user?.email ?? null,
        details: { by_admin: true },
      });
      return json({ ok: true });
    }

    if (action === "delete") {
      const targetId = String(body.user_id ?? "");
      if (!targetId) return json({ error: "user_id is required" }, 400);
      if (targetId === userData.user.id) return json({ error: "You cannot delete your own account" }, 400);

      const { count } = await admin
        .from("user_roles")
        .select("*", { count: "exact", head: true })
        .eq("role", "admin");
      const { data: targetRoles } = await admin.from("user_roles").select("role").eq("user_id", targetId);
      const targetIsAdmin = (targetRoles ?? []).some((r) => r.role === "admin");
      if (targetIsAdmin && (count ?? 0) <= 1) {
        return json({ error: "Cannot remove the last admin" }, 400);
      }

      const { data: targetUser } = await admin.auth.admin.getUserById(targetId);
      const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
      if (delErr) {
        console.error("user delete refused", targetId, delErr.message);
        const raw = delErr.message ?? "";
        const friendly = /constraint|violates|fiscal|locked|Database error/i.test(raw)
          ? "This account could not be removed because one of its saved records refused the change. Nothing was deleted. Please report this so the record can be corrected."
          : raw || "The account could not be removed.";
        return json({ error: friendly }, 400);
      }
      await admin.from("audit_logs").insert({
        actor_id: userData.user.id,
        actor_email: userData.user.email ?? null,
        action: "user_removed",
        target_user_id: targetId,
        target_email: targetUser?.user?.email ?? null,
        details: { roles: (targetRoles ?? []).map((r) => r.role) },
      });
      return json({ ok: true });

    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Unexpected error" }, 500);
  }
});
