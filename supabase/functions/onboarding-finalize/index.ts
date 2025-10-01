import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

type Role = 'owner' | 'admin' | 'teacher' | 'student' | 'parent';

type FinalizeInput = {
  first_name: string;
  last_name: string;
  address?: string | null;
  role: Role;
  join_code?: string | null;
  join_email?: string | null;
  tenant_name?: string | null;
  subjects?: string[];
  grade?: string | null;
  parent_email?: string | null;
  plan_key?: 'free' | 'starter' | 'growth';
  currency?: string;
  region?: string | null;
  period?: 'month' | 'year';
};

function assert(v: any, msg: string) {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
    throw new Error(msg);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST")
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const json = { ...corsHeaders, "Content-Type": "application/json" };

  try {
    const body: FinalizeInput = await req.json();

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace("Bearer ", "");
    if (!jwt) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: json });

    const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
    const svc = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: ures, error: authErr } = await userClient.auth.getUser();
    if (authErr || !ures?.user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: json });

    const uid = ures.user.id;

    assert(body.first_name, "First name required");
    assert(body.last_name, "Last name required");
    assert(body.role, "Role required");

    // merge draft payload
    const { data: draft } = await userClient
      .from("onboarding_drafts")
      .select("payload, invite_code")
      .eq("user_id", uid)
      .maybeSingle();

    const payload: any = { ...(draft?.payload ?? {}), ...body };

    // Update public.users profile
    {
      const updates = {
        id: uid,
        first_name: String(payload.first_name || '').trim(),
        last_name: String(payload.last_name || '').trim(),
        address: (payload.address ?? '') as string,
        role: payload.role as Role,
        updated_at: new Date().toISOString(),
      };

      const { error: uerr } = await svc.from("users").upsert(updates, { onConflict: "id" });
      if (uerr) return new Response(JSON.stringify({ error: `Profile update failed: ${uerr.message}` }), { status: 400, headers: json });
    }

    let tenant_id: string | null = null;
    let created_tenant = false;

    // Join via code
    if (payload.join_code) {
      const verifyRes = await fetch(`${SUPABASE_URL}/functions/v1/verify-join-code?code=${encodeURIComponent(payload.join_code)}`, {
        method: "GET",
        headers: { "Content-Type": "application/json" }
      });
      const verify = await verifyRes.json();
      if (!verify?.valid) {
        return new Response(JSON.stringify({ error: "Invalid or expired join code." }), { status: 400, headers: json });
      }

      const redeemRes = await fetch(`${SUPABASE_URL}/functions/v1/redeem-join-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ code: payload.join_code, email: payload.join_email ?? ures.user.email }),
      });
      const redeem = await redeemRes.json();
      if (!redeem?.ok) {
        return new Response(JSON.stringify({ error: redeem?.error || "Unable to redeem join code." }), { status: 400, headers: json });
      }
      tenant_id = redeem.member.tenant_id;
    }

    // Create tenant for owner/admin
    if (!tenant_id) {
      if (payload.role === "owner" || payload.role === "admin") {
        if (!payload.tenant_name || String(payload.tenant_name).trim() === '') {
          return new Response(JSON.stringify({ error: "Institution name required" }), { status: 400, headers: json });
        }
        
        // Calculate trial end date (7 days from now)
        const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        
        const { data: trow, error: terr } = await svc
          .from("tenants")
          .insert({ 
            name: String(payload.tenant_name).trim(), 
            plan: "starter", // Start with Starter trial
            status: "active",
            trial_ends_at: trialEndsAt
          })
          .select("id")
          .single();
        if (terr) return new Response(JSON.stringify({ error: `Tenant create failed: ${terr.message}` }), { status: 400, headers: json });

        tenant_id = trow.id;
        created_tenant = true;

        const roleToApply: Role = payload.role === "owner" ? "owner" : "admin";
        const { error: merr } = await svc.from("tenant_members").insert({ tenant_id, user_id: uid, role: roleToApply, status: "active" });
        if (merr) return new Response(JSON.stringify({ error: `Failed to add member: ${merr.message}` }), { status: 400, headers: json });
        
        // Initialize tenant_features for Starter plan
        const starterFeatures = [
          'students.view','courses.view','classes.view',
          'attendance.view','results.view','notices.view','fees.view',
          'students.create','students.update','students.delete',
          'courses.create','courses.update','courses.delete',
          'classes.create','classes.update','classes.delete','classes.reschedule',
          'attendance.record','attendance.import',
          'results.enter','results.publish','results.export',
          'notices.send',
          'fees.record_manual','fees.export',
          'staff.invite','org.manage','settings.integrations',
          'portal.parent','portal.student',
        ];
        
        const featureInserts = starterFeatures.map(feature => ({
          tenant_id,
          feature,
          enabled: true
        }));
        
        const { error: featErr } = await svc.from("tenant_features").insert(featureInserts);
        if (featErr) console.error("Warning: Failed to initialize tenant_features:", featErr);
        
      } else {
        return new Response(JSON.stringify({ error: "Join code required to join an existing institution." }), { status: 400, headers: json });
      }
    }

    // Role-specific records
    if (payload.role === "teacher") {
      const subjects = Array.isArray(payload.subjects) ? payload.subjects : [];
      const { error: terr } = await svc
        .from("instructors")
        .upsert({ id: uid, subjects, courses: [], updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (terr) return new Response(JSON.stringify({ error: `Instructor save failed: ${terr.message}` }), { status: 400, headers: json });
    }

    if (payload.role === "student") {
      const { error: serr } = await svc
        .from("students")
        .upsert({ id: uid, parent_email: payload.parent_email ?? null, grade: payload.grade ?? '', enrolled_courses: [], updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (serr) return new Response(JSON.stringify({ error: `Student save failed: ${serr.message}` }), { status: 400, headers: json });
    }

    // Optional subscription start
    let subscription: any = null;
    if (created_tenant && (payload.plan_key && payload.plan_key !== "free")) {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/start-subscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ tenant_id, plan_key: payload.plan_key, currency: payload.currency || "USD", region: payload.region || null, period: payload.period || "month" }),
      });
      const subJson = await res.json();
      if (!res.ok) {
        subscription = { error: subJson?.error || "subscription_error" };
      } else {
        subscription = subJson?.subscription;
      }
    }

    // cleanup draft
    await userClient.from("onboarding_drafts").delete().eq("user_id", uid);

    return new Response(JSON.stringify({ ok: true, tenant_id, role: payload.role, subscription }), { headers: json });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message || "Internal error" }), { status: 500, headers: json });
  }
});


