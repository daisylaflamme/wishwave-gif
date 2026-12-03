import { useState } from "react";
import { Zap, Plus, ExternalLink, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCredits } from "@/hooks/useCredits";
import { useAuth } from "@/hooks/useAuth";
import { isNativeApp, openExternal } from "@/lib/platform";
import { PromoCodeModal } from "@/components/PromoCodeModal";
import { SITE_URL } from "@/lib/site";
import { CREDIT_MEANING, creditsText } from "@/lib/creditPacks";

interface CreditsBadgeProps {
  /** Web only: opens the pricing dialog. The native app shows "Manage" instead. */
  onBuyClick?: () => void;
}

const WEB_MANAGE_URL = SITE_URL;

export function CreditsBadge({ onBuyClick }: CreditsBadgeProps) {
  const { credits, loading } = useCredits();
  const { user } = useAuth();
  const native = isNativeApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [promoOpen, setPromoOpen] = useState(false);

  const label = loading ? "…" : `${creditsText(credits)} left`;

  const handleNativeManage = () => setConfirmOpen(true);

  const openWebManage = async () => {
    setConfirmOpen(false);
    const url = new URL(WEB_MANAGE_URL);
    if (user?.email) url.searchParams.set("email", user.email);
    await openExternal(url.toString());
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <div
          title={CREDIT_MEANING}
          className="flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-3 py-1 text-sm font-medium text-foreground"
        >
          <Zap className="h-3.5 w-3.5 text-primary" />
          {label}
        </div>
        {/* Promo codes unlock credits outside in-app purchase, which the App Store doesn't allow
            (guideline 3.1.1), so they are web-only. */}
        {!native && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setPromoOpen(true)}
          className="gap-1 min-h-[44px] sm:min-h-0"
          aria-label="Redeem promo code"
        >
          <Gift className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Redeem</span>
        </Button>
        )}
        {native ? (
          <Button
            size="sm"
            variant="outline"
            onClick={handleNativeManage}
            className="gap-1 min-h-[44px] sm:min-h-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Manage
          </Button>
        ) : onBuyClick ? (
          <Button
            size="sm"
            variant="outline"
            onClick={onBuyClick}
            className="gap-1 min-h-[44px] sm:min-h-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Buy more
          </Button>
        ) : null}
      </div>

      <PromoCodeModal open={promoOpen} onOpenChange={setPromoOpen} />

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Manage your account</DialogTitle>
            <DialogDescription>
              You'll be taken to gifspark.app in your browser to manage your account.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button onClick={openWebManage} className="gap-1.5">
              <ExternalLink className="h-4 w-4" />
              Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
