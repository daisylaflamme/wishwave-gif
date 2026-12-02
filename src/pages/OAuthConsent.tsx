import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type Details = {
  clientName: string;
  redirectUri: string;
  email: string;
  scopes: string[];
};

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; details: Details }
  | { kind: "redirecting" };

const SCOPE_LABELS: Record<string, string> = {
  openid: "Confirm who you are",
  email: "Share your email address",
  profile: "Share your basic profile",
};

function hostOf(uri: string) {
  try {
    return new URL(uri).host;
  } catch {
    return uri;
  }
}

export default function OAuthConsent() {
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id") ?? "";
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!authorizationId) {
        setPhase({ kind: "error", message: "This connection link is missing its request details. Start the connection again from your assistant." });
        return;
      }
      const { data: sess } = await supabase.auth.getSession();
      if (!active) return;
      if (!sess.session) {
        const next = window.location.pathname + window.location.search;
        window.location.replace("/auth?next=" + encodeURIComponent(next));
        return;
      }
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (!active) return;
      if (error || !data) {
        setPhase({ kind: "error", message: "This connection request has expired or is no longer valid. Start the connection again from your assistant." });
        return;
      }
      if (!("client" in data) || !data.client) {
        const immediate = "redirect_url" in data ? data.redirect_url : undefined;
        if (immediate) {
          setPhase({ kind: "redirecting" });
          window.location.href = immediate;
          return;
        }
        setPhase({ kind: "error", message: "This connection request couldn't be read. Start the connection again from your assistant." });
        return;
      }
      const scopeString = (data as { scope?: string }).scope ?? "";
      setPhase({
        kind: "ready",
        details: {
          clientName: data.client.name || "An app",
          redirectUri: data.redirect_uri,
          email: data.user?.email ?? sess.session.user.email ?? "",
          scopes: scopeString.split(/\s+/).filter(Boolean),
        },
      });
    })();
    return () => {
      active = false;
    };
  }, [authorizationId]);

  async function decide(approve: boolean) {
    setBusy(approve ? "approve" : "deny");
    const { data, error } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    if (error || !data?.redirect_url) {
      setBusy(null);
      setPhase({
        kind: "error",
        message: approve
          ? "We couldn't finish connecting. Please start the connection again from your assistant."
          : "We couldn't cancel this request cleanly. You can close this page.",
      });
      return;
    }
    setPhase({ kind: "redirecting" });
    window.location.href = data.redirect_url;
  }

  async function switchAccount() {
    await supabase.auth.signOut();
    const next = window.location.pathname + window.location.search;
    window.location.replace("/auth?next=" + encodeURIComponent(next));
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-soft px-4 py-10">
      <Helmet>
        <title>Connect an app — GifSpark</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <main className="w-full max-w-md bg-card rounded-2xl shadow-lg border p-8 space-y-6">
        <Link to="/" className="inline-flex items-center gap-2">
          <Sparkles className="h-6 w-6 text-primary" aria-hidden />
          <span className="text-2xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">GifSpark</span>
        </Link>

        {(phase.kind === "loading" || phase.kind === "redirecting") && (
          <div className="flex items-center gap-3 text-muted-foreground" role="status">
            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden />
            <span>{phase.kind === "loading" ? "Loading connection request…" : "Returning you to your assistant…"}</span>
          </div>
        )}

        {phase.kind === "error" && (
          <div className="space-y-4">
            <h1 className="text-lg font-semibold text-foreground">Connection not completed</h1>
            <p role="alert" className="text-sm text-muted-foreground">{phase.message}</p>
            <Button asChild variant="outline" className="w-full">
              <Link to="/">Back to GifSpark</Link>
            </Button>
          </div>
        )}

        {phase.kind === "ready" && (
          <div className="space-y-5">
            <div className="space-y-2">
              <h1 className="text-xl font-semibold text-foreground">
                Connect {phase.details.clientName} to GifSpark
              </h1>
              <p className="text-sm text-muted-foreground">
                This lets {phase.details.clientName} use GifSpark as you: see your credit balance, your animations and your purchase history.
              </p>
            </div>

            <dl className="rounded-xl border bg-muted/40 p-4 text-sm space-y-2">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Signed in as</dt>
                <dd className="font-medium text-foreground truncate">{phase.details.email || "your account"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Returns to</dt>
                <dd className="font-medium text-foreground truncate">{hostOf(phase.details.redirectUri)}</dd>
              </div>
            </dl>

            {phase.details.scopes.length > 0 && (
              <ul className="text-sm space-y-1.5">
                {phase.details.scopes.map((scope) => (
                  <li key={scope} className="flex items-center gap-2 text-foreground">
                    <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden />
                    {SCOPE_LABELS[scope] ?? `Additional permission requested: ${scope}`}
                  </li>
                ))}
              </ul>
            )}

            <p className="text-xs text-muted-foreground">
              This does not bypass GifSpark's own permissions — the app can only see what you can see.
            </p>

            <div className="flex flex-col gap-2">
              <Button size="lg" className="w-full rounded-xl" disabled={busy !== null} onClick={() => decide(true)}>
                {busy === "approve" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Approve
              </Button>
              <Button size="lg" variant="outline" className="w-full rounded-xl" disabled={busy !== null} onClick={() => decide(false)}>
                {busy === "deny" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Cancel connection
              </Button>
              <button
                type="button"
                className="text-xs text-muted-foreground underline hover:text-foreground mt-1"
                disabled={busy !== null}
                onClick={switchAccount}
              >
                Use a different account
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
