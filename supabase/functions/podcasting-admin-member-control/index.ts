import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGIN = "https://crowrulesentertainment-oss.github.io";
const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store",
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const clean = (v: unknown, max = 240) => String(v ?? "").trim().slice(0, max);
const ROLES = ["Member", "Listener", "Creator", "Host", "Guest", "Moderator"];
const STATUSES = ["Active", "Pending", "Suspended"];
const MEMBERSHIPS = ["Free", "Pro", "Premium", "Creator", "Owner"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== ORIGIN) return reply({ error: "Origin not allowed." }, 403);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !anonKey) return reply({ error: "Member control service is not configured." }, 503);
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "Sign-in required." }, 401);

  const caller = createClient(url, anonKey, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await caller.auth.getUser(token);
  if (authError || !authData.user) return reply({ error: "Your administrator session is invalid or expired." }, 401);
  const adminDb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: admin, error: adminError } = await adminDb.from("cr_admins").select("user_id,role,is_active").eq("user_id", authData.user.id).eq("is_active", true).maybeSingle();
  if (adminError || !admin || !["admin", "owner", "super_admin"].includes(String(admin.role ?? "").toLowerCase())) {
    return reply({ error: "Active CrowRules administrator access is required." }, 403);
  }

  let input: any;
  try { input = await req.json(); } catch { return reply({ error: "Invalid request body." }, 400); }
  const action = clean(input.action, 30);

  if (action === "list") {
    const search = clean(input.search, 120).toLowerCase();
    const { data: members, error } = await adminDb.from("members")
      .select("id,user_id,first_name,last_name,display_name,username,email,role,status,membership_type,points,bio,created_at,last_active_at,suspension_reason,suspended_until")
      .order("created_at", { ascending: false }).limit(5000);
    if (error) return reply({ error: "Could not load member records." }, 500);

    const roleRows = new Map<string, string[]>();
    const memberIds = (members ?? []).map((m: any) => m.id);
    for (let offset = 0; offset < memberIds.length; offset += 500) {
      const batch = memberIds.slice(offset, offset + 500);
      if (!batch.length) continue;
      const { data: assignedRoles, error: rolesError } = await adminDb.from("member_roles")
        .select("member_id,role").in("member_id", batch).order("created_at", { ascending: true });
      if (rolesError) return reply({ error: "Could not load member role assignments." }, 500);
      for (const row of assignedRoles ?? []) {
        const list = roleRows.get(row.member_id) ?? [];
        if (row.role && !list.includes(row.role)) list.push(row.role);
        roleRows.set(row.member_id, list);
      }
    }
    const authUsers = new Map<string, any>();
    let page = 1;
    while (page <= 20) {
      const { data, error: listError } = await adminDb.auth.admin.listUsers({ page, perPage: 1000 });
      if (listError) return reply({ error: "Could not load authenticated account details." }, 500);
      for (const u of data.users ?? []) authUsers.set(u.id, u);
      if (!data.nextPage || !(data.users ?? []).length) break;
      page = data.nextPage;
    }
    const rows = (members ?? []).map((m: any) => {
      const auth = m.user_id ? authUsers.get(m.user_id) : null;
      return {
        id: m.id, user_id: m.user_id, first_name: m.first_name, last_name: m.last_name,
        display_name: m.display_name, username: m.username, email: auth?.email ?? m.email ?? "",
        role: m.role, secondary_role: (roleRows.get(m.id) ?? []).find((r: string) => r !== m.role) ?? "",
        roles: roleRows.get(m.id)?.length ? roleRows.get(m.id) : (m.role ? [m.role] : []),
        status: m.status, membership_type: m.membership_type, points: m.points,
        bio: m.bio, created_at: m.created_at, last_active_at: m.last_active_at,
        suspension_reason: m.suspension_reason, suspended_until: m.suspended_until,
        email_confirmed: !!auth?.email_confirmed_at,
      };
    }).filter((m: any) => !search || [m.first_name,m.last_name,m.display_name,m.username,m.email,m.role,m.secondary_role,m.status].some(v => String(v ?? "").toLowerCase().includes(search)));
    return reply({ ok: true, members: rows, total: rows.length });
  }

  if (action === "update") {
    const memberId = clean(input.member_id, 80);
    if (!memberId) return reply({ error: "Member record is required." }, 400);
    const { data: member, error: memberError } = await adminDb.from("members")
      .select("id,user_id,first_name,last_name,display_name,username,bio,membership_type,points,role,status,suspension_reason,suspended_by,suspended_until,updated_at").eq("id", memberId).maybeSingle();
    if (memberError || !member) return reply({ error: "Member record was not found." }, 404);
    if (member.user_id === authData.user.id && (input.role !== undefined || input.secondary_role !== undefined || input.status === "Suspended")) {
      return reply({ error: "For safety, you cannot change your own role or suspend your own administrator account here." }, 409);
    }

    const patch: Record<string, unknown> = {};
    for (const key of ["first_name","last_name","display_name","username","bio"]) {
      if (input[key] !== undefined) patch[key] = clean(input[key], key === "bio" ? 2000 : 120) || null;
    }
    if (input.membership_type !== undefined) {
      const value = clean(input.membership_type, 30);
      if (!MEMBERSHIPS.includes(value)) return reply({ error: "Invalid membership type." }, 400);
      patch.membership_type = value;
    }
    if (input.points !== undefined) {
      const points = Number(input.points);
      if (!Number.isSafeInteger(points) || points < 0 || points > 100000000) return reply({ error: "Points must be a whole number between 0 and 100,000,000." }, 400);
      patch.points = points;
    }
    if (input.status !== undefined) {
      const status = clean(input.status, 20);
      if (!STATUSES.includes(status)) return reply({ error: "Invalid member status." }, 400);
      patch.status = status;
      if (status === "Suspended") {
        patch.suspension_reason = clean(input.suspension_reason, 500) || "Suspended by a CrowRules administrator";
        patch.suspended_by = authData.user.id;
        if (input.suspended_until) {
          const until = new Date(input.suspended_until);
          if (!Number.isFinite(until.getTime()) || until.getTime() <= Date.now()) return reply({ error: "Suspension end must be a valid future date." }, 400);
          patch.suspended_until = until.toISOString();
        } else {
          patch.suspended_until = null;
        }
      } else {
        patch.suspension_reason = null;
        patch.suspended_by = null;
        patch.suspended_until = null;
      }
    }
    let requestedRoles: string[] | null = null;
    let previousRoles: string[] = [];
    if (input.role !== undefined || input.secondary_role !== undefined) {
      const primaryRole = input.role !== undefined ? clean(input.role, 30) : member.role;
      const secondaryRole = clean(input.secondary_role, 30);
      if (!ROLES.includes(primaryRole)) return reply({ error: "Invalid primary member role. Administrator access is managed separately." }, 400);
      if (secondaryRole && !ROLES.includes(secondaryRole)) return reply({ error: "Invalid additional member role. Administrator access is managed separately." }, 400);
      if (secondaryRole && secondaryRole === primaryRole) return reply({ error: "Choose two different roles." }, 400);
      const { data: existingRoles, error: existingRolesError } = await adminDb.from("member_roles")
        .select("role").eq("member_id", memberId).order("created_at", { ascending: true });
      if (existingRolesError) return reply({ error: "Could not verify the current role assignments." }, 500);
      previousRoles = [...new Set((existingRoles ?? []).map((r: any) => String(r.role)).filter(Boolean))];
      if (!previousRoles.length && member.role) previousRoles = [member.role];
      // Hosts and Creators automatically retain Listener access as an additional network role. Preserve both selected roles, then append Listener when either selected role is Host or Creator.\n      requestedRoles = [...new Set([primaryRole, ...(secondaryRole ? [secondaryRole] : []), ...([primaryRole, secondaryRole].some((role) => role === "Host" || role === "Creator") ? ["Listener"] : [])])];
      patch.role = primaryRole;
    }
    patch.updated_at = new Date().toISOString();

    const restoreRoleIndex = async () => {
      const { error: clearError } = await adminDb.from("member_roles").delete().eq("member_id", memberId);
      if (clearError) throw clearError;
      if (previousRoles.length) {
        const { error: restoreError } = await adminDb.from("member_roles").insert(previousRoles.map((role) => ({ member_id: memberId, role })));
        if (restoreError) throw restoreError;
      }
    };

    let rolesChanged = false;
    if (requestedRoles) {
      const { error: deleteRoleError } = await adminDb.from("member_roles").delete().eq("member_id", memberId);
      if (deleteRoleError) return reply({ error: "Role assignments could not be prepared. " + deleteRoleError.message }, 500);
      const { error: roleError } = await adminDb.from("member_roles").insert(requestedRoles.map((role) => ({ member_id: memberId, role })));
      if (roleError) {
        await restoreRoleIndex();
        return reply({ error: "Role assignment failed; the previous roles were restored. " + roleError.message }, 500);
      }
      rolesChanged = true;
    }

    const { data: updated, error: updateError } = await adminDb.from("members")
      .update(patch).eq("id", memberId)
      .select("id,user_id,role,status,membership_type,points").single();
    if (updateError) {
      if (rolesChanged) await restoreRoleIndex();
      return reply({ error: updateError.message.includes("username") ? "That username is already in use." : "Member update failed: " + updateError.message }, 400);
    }

    if (input.status !== undefined && member.user_id) {
      let ban_duration = "none";
      if (input.status === "Suspended") {
        if (patch.suspended_until) {
          const remainingMs = new Date(String(patch.suspended_until)).getTime() - Date.now();
          ban_duration = Math.max(1, Math.ceil(remainingMs / 3600000)) + "h";
        } else {
          ban_duration = "876000h";
        }
      }
      const { error: authUpdateError } = await adminDb.auth.admin.updateUserById(member.user_id, { ban_duration });
      if (authUpdateError) {
        await adminDb.from("members").update({
          first_name: member.first_name,
          last_name: member.last_name,
          display_name: member.display_name,
          username: member.username,
          bio: member.bio,
          membership_type: member.membership_type,
          points: member.points,
          role: member.role,
          status: member.status,
          suspension_reason: member.suspension_reason,
          suspended_by: member.suspended_by,
          suspended_until: member.suspended_until
        }).eq("id", memberId);
        if (rolesChanged) await restoreRoleIndex();
        return reply({ error: "Sign-in restriction failed; the previous member and role settings were restored. " + authUpdateError.message }, 500);
      }
    }
    return reply({ ok: true, member: updated });
  }

  return reply({ error: "Unsupported member-control action." }, 400);
});
