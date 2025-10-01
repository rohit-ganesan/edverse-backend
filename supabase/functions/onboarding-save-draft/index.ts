import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

type DraftInput = {
  step: number;
  data: Record<string, unknown>;
  invite_code?: string | null;
  tenant_hint?: string | null;
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST")
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace("Bearer ", "");
    if (!jwt) return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });

    const { data: userRes, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userRes?.user)
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

    const body: DraftInput = await req.json();

    const { data: existing } = await userClient
      .from("onboarding_drafts")
      .select("payload, step, invite_code, tenant_hint")
      .eq("user_id", userRes.user.id)
      .maybeSingle();

    const mergedPayload = { ...(existing?.payload ?? {}), ...(body.data ?? {}) };
    const nextStep = Math.max(existing?.step ?? 1, body.step ?? 1);
    const invite_code = body.invite_code ?? existing?.invite_code ?? null;
    const tenant_hint = body.tenant_hint ?? existing?.tenant_hint ?? null;

    const { data, error } = await userClient
      .from("onboarding_drafts")
      .upsert({
        user_id: userRes.user.id,
        step: nextStep,
        payload: mergedPayload,
        invite_code,
        tenant_hint,
      })
      .select()
      .single();

    if (error)
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

    return new Response(JSON.stringify({ ok: true, draft: data }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message || "Internal error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});


