import { useEffect, useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { CheckCircle2, Loader2, Sparkles, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Seo } from "@/components/Seo";
import { useCredits } from "@/hooks/useCredits";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

type Phase = "processing" | "ready" | "timeout";

export default function PaymentSuccess() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const { user } = useAuth();
  const { credits, refetch } = useCredits();
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("processing");

  // Wait for the webhook to record this purchase. It adds the credits in the same
  // transaction, so this is right whatever the balance was and whenever the webhook ran.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const maxAttempts = 8; // ~16s total

    const creditsAdded = async () => {
      if (!sessionId) return false;
      const { data: purchase } = await supabase
        .from("purchases")
        .select("id")
        .eq("stripe_session_id", sessionId)
        .maybeSingle();
      if (!purchase) return false;
      // Load the new balance before showing it.
      return (await refetch()).isSuccess;
    };

    const tick = async () => {
      attempts += 1;
      const added = await creditsAdded();
      if (cancelled) return;
      if (added) setPhase("ready");
      else if (attempts >= maxAttempts) setPhase("timeout");
      else timer = setTimeout(tick, 2000);
    };
    tick();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, sessionId, refetch]);

  // Auto-return to home once credits are confirmed, with time to read the receipt line
  useEffect(() => {
    if (phase !== "ready") return;
    const t = setTimeout(() => navigate("/", { replace: true }), 6000);
    return () => clearTimeout(t);
  }, [phase, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-gradient-soft">
      <Seo page="paymentSuccess" />
      <div className="max-w-md w-full bg-card rounded-2xl shadow-lg border p-8 text-center space-y-4">
        {phase === "processing" && (
          <>
            <Loader2 className="h-12 w-12 mx-auto text-primary animate-spin" />
            <h1 className="text-2xl font-bold">Payment successful 🎉</h1>
            <p className="text-sm text-muted-foreground">
              Processing your purchase… your credits are being added to your account.
            </p>
          </>
        )}

        {phase === "ready" && (
          <>
            <CheckCircle2 className="h-12 w-12 mx-auto text-green-600" />
            <h1 className="text-2xl font-bold">Your credits are ready</h1>
            <p className="text-sm text-muted-foreground">
              You now have{" "}
              <span className="font-semibold text-foreground">
                {credits} {credits === 1 ? "credit" : "credits"}
              </span>
              . Returning you to GifSpark…
            </p>
            <Button asChild size="lg" className="w-full gap-2 mt-2">
              <Link to="/">
                <Sparkles className="h-4 w-4" />
                Back to GifSpark
              </Link>
            </Button>
          </>
        )}

        {phase === "timeout" && (
          <>
            <AlertCircle className="h-12 w-12 mx-auto text-amber-600" />
            <h1 className="text-2xl font-bold">Payment received</h1>
            <p className="text-sm text-muted-foreground">
              Your payment was received. Credits may take a moment to appear. Please refresh, or
              check your Payment History.
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <Button asChild size="lg" className="w-full gap-2">
                <Link to="/">
                  <Sparkles className="h-4 w-4" />
                  Back to GifSpark
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link to="/payment-history">View Payment History</Link>
              </Button>
            </div>
          </>
        )}

        {sessionId && user?.email && (
          <p className="text-sm text-muted-foreground break-words">
            A receipt from Stripe is emailed to{" "}
            <span className="font-medium text-foreground">{user.email}</span>.
          </p>
        )}

        {sessionId && (
          <p className="text-xs text-muted-foreground break-all pt-2">
            Reference: {sessionId}
          </p>
        )}
      </div>
    </div>
  );
}
