// ============================================================================
// SERVERLESS: KEEP-ALIVE SUPABASE MULTI-TENANT
// ============================================================================
const { getSupabaseConfig, buildSupabaseHeaders } = require("./utils");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  const { supabaseUrl, serviceKey, anonKey } = getSupabaseConfig();
  const apiKey = serviceKey || anonKey;

  if (!supabaseUrl || !apiKey) {
    return res.status(200).json({ ok: true, skipped: "supabase_unconfigured" });
  }

  try {
    const r = await fetch(`${supabaseUrl}/rest/v1/lojas_publicas?select=id&limit=1`, {
      method: "GET",
      headers: buildSupabaseHeaders(apiKey, false)
    });

    if (!r.ok) {
      return res.status(502).json({ ok: false, status: r.status });
    }

    return res.status(200).json({
      ok: true,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
