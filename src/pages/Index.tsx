import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ImageUpload } from "@/components/ImageUpload";
import { ImageRepositionDialog } from "@/components/ImageRepositionDialog";
import { StyleSelector } from "@/components/StyleSelector";
import { ProgressOverlay } from "@/components/ProgressOverlay";
import { ResultView } from "@/components/ResultView";
import { GenerationHistory } from "@/components/GenerationHistory";
import { GifInfo } from "@/components/GifInfo";
import { ConfettiBackground } from "@/components/ConfettiBackground";
import { SignInDialog } from "@/components/SignInDialog";
import { CreationAgentTools } from "@/components/CreationAgentTools";
const PricingModal = lazy(() =>
  import("@/components/PricingModal").then((m) => ({ default: m.PricingModal }))
);
import { SupportChatButton } from "@/components/support/SupportChatButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Link } from "react-router-dom";
import { MOTION_STYLES, FRAME_STYLES, CUSTOM_MOTION_MAX, validateCustomMotion } from "@/lib/constants";
import type { MotionStyle, FrameStyle } from "@/lib/constants";
import { Textarea } from "@/components/ui/textarea";
import {
  AUDIO_STYLES,
  DEFAULT_AUDIO_STYLE,
  MUSIC_CREDIT_SHORT,
  MUSIC_CREDITS_PATH,
  MUSIC_OPTIONS,
  type AudioStyle,
} from "@/lib/music";
import { useGeneration } from "@/hooks/useGeneration";
import { useMusicPreview } from "@/hooks/useMusicPreview";
import { creditsRemainingText, hasNoCredits, outOfCreditsAction, shouldAutoOpenPaywall } from "@/lib/creditGate";
import { useAuth } from "@/hooks/useAuth";
import { useCredits } from "@/hooks/useCredits";
import { uploadCache } from "@/lib/uploadCache";
import type { CropTransform } from "@/lib/imageCrop";
import { Wand2, ShoppingCart, ExternalLink, Play, Square } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { isNativeApp, openExternal } from "@/lib/platform";

const WEB_APP_URL = "https://gifspark.lovable.app";

const MOTION_STORAGE_KEY = "wishwave:motionStyle";
const RECIPIENT_STORAGE_KEY = "wishwave:recipientMessage";
const AUDIO_STORAGE_KEY = "wishwave:audioStyle";
const FRAME_STORAGE_KEY = "wishwave:frameStyle";
const CUSTOM_PROMPT_STORAGE_KEY = "wishwave:customMotionPrompt";

const Index = () => {
  const [selectedImage, setSelectedImage] = useState<File | null>(() => uploadCache.get().file);
  const [originalImage, setOriginalImage] = useState<File | null>(() => uploadCache.get().original);
  const [savedTransform, setSavedTransform] = useState<CropTransform | null>(() => uploadCache.get().transform);
  const [repositionOpen, setRepositionOpen] = useState(false);
  const [isFirstCrop, setIsFirstCrop] = useState(false);
  const [recipientMessage, setRecipientMessage] = useState(
    () => (typeof window !== "undefined" && sessionStorage.getItem(RECIPIENT_STORAGE_KEY)) || "",
  );
  const [motionStyle, setMotionStyle] = useState<MotionStyle>(() => {
    if (typeof window === "undefined") return "wave";
    const stored = sessionStorage.getItem(MOTION_STORAGE_KEY) as MotionStyle | null;
    return stored && MOTION_STYLES.some((m) => m.id === stored) ? stored : "wave";
  });
  const [audioStyle, setAudioStyle] = useState<AudioStyle>(() => {
    if (typeof window === "undefined") return DEFAULT_AUDIO_STYLE;
    const stored = sessionStorage.getItem(AUDIO_STORAGE_KEY) as AudioStyle | null;
    return stored && AUDIO_STYLES.includes(stored) ? stored : DEFAULT_AUDIO_STYLE;
  });
  const [frameStyle, setFrameStyle] = useState<FrameStyle>(() => {
    if (typeof window === "undefined") return "none";
    const stored = sessionStorage.getItem(FRAME_STORAGE_KEY) as FrameStyle | null;
    return stored && FRAME_STYLES.some((f) => f.id === stored) ? stored : "none";
  });
  const [signInOpen, setSignInOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [customPrompt, setCustomPrompt] = useState(
    () => (typeof window !== "undefined" && sessionStorage.getItem(CUSTOM_PROMPT_STORAGE_KEY)) || "",
  );
  const customPromptError = motionStyle === "custom" && customPrompt.length > 0
    ? validateCustomMotion(customPrompt)
    : null;

  // Persist motion + message across navigation (e.g. visiting /legal)
  useEffect(() => {
    sessionStorage.setItem(MOTION_STORAGE_KEY, motionStyle);
  }, [motionStyle]);
  useEffect(() => {
    sessionStorage.setItem(RECIPIENT_STORAGE_KEY, recipientMessage);
  }, [recipientMessage]);
  useEffect(() => {
    sessionStorage.setItem(AUDIO_STORAGE_KEY, audioStyle);
  }, [audioStyle]);
  useEffect(() => {
    sessionStorage.setItem(FRAME_STORAGE_KEY, frameStyle);
  }, [frameStyle]);
  useEffect(() => {
    sessionStorage.setItem(CUSTOM_PROMPT_STORAGE_KEY, customPrompt);
  }, [customPrompt]);
  const { status, error, result, generate, reset, setResult } = useGeneration();
  const { user } = useAuth();
  const { credits, loading: creditsLoading } = useCredits();
  const { toast } = useToast();
  const native = isNativeApp();

  const noCredits = hasNoCredits({ signedIn: !!user, loading: creditsLoading, credits });

  // Auto-open paywall when user lands with 0 credits and tries to interact (web only).
  // Suppress while a generation is in flight so the modal doesn't pop over the loading state.
  const isGenerating =
    status === "uploading" ||
    status === "generating_video" ||
    status === "rendering_final" ||
    status === "finalizing";
  useEffect(() => {
    if (shouldAutoOpenPaywall({ native, noCredits, hasImage: !!selectedImage, isGenerating })) {
      setPricingOpen(true);
    }
  }, [native, noCredits, selectedImage, isGenerating]);

  const requireAuth = (): boolean => {
    if (!user) {
      setSignInOpen(true);
      return false;
    }
    return true;
  };

  const handleOutOfCredits = () => {
    if (outOfCreditsAction(native) === "toast") {
      toast({
        title: "You're out of credits",
        description: "Manage your account on gifspark.app",
      });
    } else {
      setPricingOpen(true);
    }
  };

  const handleImageSelect = (file: File) => {
    if (!requireAuth()) return;
    if (noCredits) {
      handleOutOfCredits();
      return;
    }
    // Stash the original; don't set the cropped `selectedImage` until the user confirms framing.
    setOriginalImage(file);
    setSavedTransform(null);
    uploadCache.setOriginal(file, null);
    setIsFirstCrop(true);
    setRepositionOpen(true);
  };

  const handleAdjustFraming = () => {
    if (!originalImage) return;
    setIsFirstCrop(false);
    setRepositionOpen(true);
  };

  const handleRepositionConfirm = (croppedFile: File, transform: CropTransform) => {
    setSelectedImage(croppedFile);
    setSavedTransform(transform);
    const previewUrl = URL.createObjectURL(croppedFile);
    uploadCache.set(croppedFile, previewUrl);
    uploadCache.setOriginal(originalImage, transform);
    setRepositionOpen(false);
    setIsFirstCrop(false);
  };

  const handleRepositionCancel = () => {
    setRepositionOpen(false);
    if (isFirstCrop) {
      // No previous crop existed — drop everything back to the upload state.
      setOriginalImage(null);
      setSavedTransform(null);
      setSelectedImage(null);
      uploadCache.clear();
    }
    setIsFirstCrop(false);
  };

  const handleClearImage = () => {
    setSelectedImage(null);
    setOriginalImage(null);
    setSavedTransform(null);
    uploadCache.clear();
  };

  const preview = useMusicPreview();
  const previewLabel = MUSIC_OPTIONS.find((o) => o.id === preview.playingId)?.label;

  // Never keep a preview playing once generation starts or a result is shown.
  useEffect(() => {
    if (status !== "idle") preview.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const handleGenerate = () => {
    if (!requireAuth()) return;
    if (noCredits) {
      handleOutOfCredits();
      return;
    }
    if (!selectedImage) {
      toast({
        variant: "destructive",
        title: "No photo selected",
        description: "Please upload a photo first.",
      });
      return;
    }
    if (!consent) {
      toast({
        variant: "destructive",
        title: "Please confirm consent",
        description: "You need permission from anyone in the photo before we can generate.",
      });
      return;
    }
    if (motionStyle === "custom") {
      const err = validateCustomMotion(customPrompt);
      if (err) {
        toast({ variant: "destructive", title: "Check your custom motion", description: err });
        return;
      }
    }
    generate(selectedImage, recipientMessage, motionStyle, audioStyle, frameStyle, motionStyle === "custom" ? customPrompt : undefined);
  };

  const handleCreateAnother = () => {
    setSelectedImage(null);
    setOriginalImage(null);
    setSavedTransform(null);
    setRecipientMessage("");
    setMotionStyle("wave");
    setAudioStyle(DEFAULT_AUDIO_STYLE);
    setFrameStyle("none");
    setConsent(false);
    setCustomPrompt("");
    uploadCache.clear();
    sessionStorage.removeItem(MOTION_STORAGE_KEY);
    sessionStorage.removeItem(RECIPIENT_STORAGE_KEY);
    sessionStorage.removeItem(AUDIO_STORAGE_KEY);
    sessionStorage.removeItem(FRAME_STORAGE_KEY);
    sessionStorage.removeItem(CUSTOM_PROMPT_STORAGE_KEY);
    reset();
  };

  if (result) {
    return (
      <div className="min-h-screen relative flex flex-col">
        <ConfettiBackground />
        <div className="relative z-10 flex-1">
          <Header
            onRequireSignIn={() => setSignInOpen(true)}
            onBuyCredits={native ? undefined : () => setPricingOpen(true)}
            onLogoClick={handleCreateAnother}
          />
          <main className="container max-w-4xl mx-auto px-4 sm:px-6 pb-16">
            <ResultView
              key={result.generationId ?? result.videoUrl}
              result={result}
              onCreateAnother={handleCreateAnother}
            />
          </main>
        </div>
        {!native && pricingOpen && (
          <Suspense fallback={null}>
            <PricingModal open={pricingOpen} onOpenChange={setPricingOpen} />
          </Suspense>
        )}
        <SupportChatButton />
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen relative bg-gradient-soft">
      <Helmet>
        <title>GifSpark — Animate your photos in seconds</title>
        <meta name="description" content="Turn any portrait into a shareable animated photo. Download as MP4, animated WebP, or GIF. AI-powered, ready in seconds." />
        <link rel="canonical" href="https://gifspark.lovable.app/" />
        <meta property="og:title" content="GifSpark — Animate your photos in seconds" />
        <meta property="og:description" content="Turn any portrait into a shareable animated photo. Download as MP4, animated WebP, or GIF." />
        <meta property="og:url" content="https://gifspark.lovable.app/" />
      </Helmet>
      <ConfettiBackground />
      <div className="relative z-10">
        <Header
          onRequireSignIn={() => setSignInOpen(true)}
          onBuyCredits={native ? undefined : () => setPricingOpen(true)}
        />

        <CreationAgentTools
          editable={status === "idle"}
          signedIn={!!user}
          creditsLoading={creditsLoading}
          credits={credits}
          hasPhoto={!!selectedImage}
          motionStyle={motionStyle}
          customPrompt={customPrompt}
          frameStyle={frameStyle}
          message={recipientMessage}
          onMotionChange={(style, prompt) => {
            setMotionStyle(style);
            if (prompt !== undefined) setCustomPrompt(prompt);
          }}
          onFrameChange={setFrameStyle}
        />
        <main className="container max-w-2xl mx-auto px-4 sm:px-6 pb-16">
          <div className="bg-card rounded-2xl shadow-lg border p-6 md:p-8 space-y-8">
            {/* Step 1: Upload */}
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                <span className="h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold">
                  1
                </span>
                Upload a Photo
              </h2>
              <p className="text-sm text-muted-foreground -mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>One portrait → an animated photo (short looping video) in seconds.</span>
                <span className="text-muted-foreground" aria-hidden="true">·</span>
                <GifInfo />
              </p>
              <ImageUpload
                onImageSelect={handleImageSelect}
                selectedImage={selectedImage}
                onClear={handleClearImage}
                onAdjust={originalImage ? handleAdjustFraming : undefined}
                onRequireAuth={requireAuth}
              />
            </div>

            {/* Step 2: Customize */}
            <div className="space-y-6">
              <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                <span className="h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold">
                  2
                </span>
                Customize
              </h2>

              <div className="space-y-1.5 max-w-xs">
                <label htmlFor="recipient-message" className="text-sm font-medium text-foreground flex items-center justify-between gap-2">
                  <span>
                    Short Message <span className="text-muted-foreground">(optional)</span>
                  </span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      recipientMessage.length > 60
                        ? recipientMessage.length >= 80
                          ? "text-destructive"
                          : "text-amber-700 dark:text-amber-400"
                        : "text-muted-foreground"
                    }`}
                  >
                    {recipientMessage.length}/80
                  </span>
                </label>
                <Input
                  id="recipient-message"
                  placeholder="Add a message (e.g., Happy Birthday!)"
                  value={recipientMessage}
                  onChange={(e) => setRecipientMessage(e.target.value.slice(0, 80))}
                  maxLength={80}
                  aria-describedby="message-help"
                />
                <p id="message-help" className="text-[11px] text-muted-foreground">
                  {recipientMessage.length >= 80
                    ? "Maximum 80 characters reached."
                    : "Keep it short — appears as an overlay on your animation (max 80 chars)."}
                </p>
              </div>

              <StyleSelector
                label="Motion Style"
                options={MOTION_STYLES}
                value={motionStyle}
                onChange={(v) => setMotionStyle(v as MotionStyle)}
              />

              {motionStyle === "custom" && (
                <div className="space-y-1.5">
                  <label htmlFor="custom-motion" className="text-sm font-medium text-foreground flex items-center justify-between gap-2">
                    <span>Custom motion</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        customPrompt.length >= CUSTOM_MOTION_MAX
                          ? "text-destructive"
                          : customPrompt.length > CUSTOM_MOTION_MAX * 0.8
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-muted-foreground"
                      }`}
                    >
                      {customPrompt.length}/{CUSTOM_MOTION_MAX}
                    </span>
                  </label>
                  <Textarea
                    id="custom-motion"
                    placeholder="Example: gentle smile and wave at camera"
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value.slice(0, CUSTOM_MOTION_MAX))}
                    maxLength={CUSTOM_MOTION_MAX}
                    rows={2}
                    aria-describedby="custom-motion-help"
                  />
                  {customPromptError ? (
                    <p className="text-[11px] text-destructive">{customPromptError}</p>
                  ) : (
                    <p id="custom-motion-help" className="text-[11px] text-muted-foreground">
                      Describe subtle realistic motion only.
                    </p>
                  )}
                </div>
              )}

              <StyleSelector
                label="Choose a frame vibe (optional)"
                options={FRAME_STYLES}
                value={frameStyle}
                onChange={(v) => setFrameStyle(v as FrameStyle)}
                compact
              />

              <StyleSelector
                label="Music"
                options={MUSIC_OPTIONS}
                value={audioStyle}
                onChange={(v) => setAudioStyle(v as AudioStyle)}
                columns="3"
                renderAccessory={(option) => {
                  if (option.id === "none") return null;
                  const id = option.id as "cheerful" | "chill";
                  const playing = preview.playingId === id;
                  return (
                    <button
                      type="button"
                      onClick={() => preview.toggle(id)}
                      data-playing={playing}
                      aria-label={`${playing ? "Stop" : "Listen to"} ${option.label}`}
                      className="inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 data-[playing=true]:border-primary data-[playing=true]:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {playing ? <Square className="h-3 w-3 fill-current" aria-hidden /> : <Play className="h-3 w-3 fill-current" aria-hidden />}
                      {playing ? "Stop" : "Listen"}
                    </button>
                  );
                }}
              >
                <audio
                  ref={preview.audioRef}
                  onEnded={preview.onEnded}
                  preload="none"
                  data-testid="music-preview-audio"
                  className="hidden"
                />
                <p role="status" aria-live="polite" className="sr-only">
                  {previewLabel ? `Playing ${previewLabel} preview` : ""}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  <Link
                    to={MUSIC_CREDITS_PATH}
                    className="inline-flex min-h-[24px] items-center underline underline-offset-2 hover:text-foreground"
                  >
                    {MUSIC_CREDIT_SHORT}
                  </Link>
                </p>
              </StyleSelector>
            </div>

            {/* Consent */}
            {selectedImage && (
              <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3 cursor-pointer hover:bg-muted/60 transition-colors">
                <Checkbox
                  checked={consent}
                  onCheckedChange={(v) => setConsent(v === true)}
                  className="mt-0.5"
                  aria-label="I confirm I have permission to use this image"
                />
                <span className="text-sm text-foreground/90 leading-snug">
                  I confirm I have permission to use this image, including from any
                  identifiable person in it.{" "}
                  <Link
                    to="/legal#consent"
                    className="text-primary underline underline-offset-2 hover:opacity-80"
                  >
                    Learn more about image consent
                  </Link>
                </span>
              </label>
            )}

            {/* Step 3: Generate */}
            <div className="pt-2 space-y-3">
              <Button
                size="lg"
                className="w-full text-lg h-14 gap-2 rounded-xl"
                onClick={handleGenerate}
                disabled={status !== "idle" || (!!user && !selectedImage) || noCredits || (!!selectedImage && !consent) || (motionStyle === "custom" && (!customPrompt.trim() || !!customPromptError))}
              >
                <Wand2 className="h-5 w-5" />
                Animate Photo
              </Button>
              {user && (
                <p className="text-xs text-center text-muted-foreground">
                  {creditsRemainingText(credits, noCredits)}
                </p>
              )}
            </div>

            {noCredits && (
              <div className="rounded-lg bg-primary/5 border border-primary/20 p-4 text-sm text-foreground text-center space-y-2">
                <p className="font-medium">You're out of credits</p>
                {native ? (
                  <>
                    <p className="text-muted-foreground text-xs">
                      Manage your account on the GifSpark website.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openExternal(WEB_APP_URL)}
                      className="gap-1.5"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Manage on gifspark.app
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="text-muted-foreground text-xs">
                      Buy more to keep creating animated photos and short videos.
                    </p>
                    <Button
                      size="sm"
                      onClick={() => setPricingOpen(true)}
                      className="gap-1.5"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      Buy credits
                    </Button>
                  </>
                )}
              </div>
            )}

            {error && (
              <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-4 text-sm text-destructive text-center">
                {error}
              </div>
            )}
          </div>

          <GenerationHistory onSelect={(gen) => setResult(gen)} />
        </main>
        <Footer />
      </div>

      {status !== "idle" && status !== "ready" && (
        <ProgressOverlay currentStatus={status} error={error} />
      )}

      <SignInDialog open={signInOpen} onOpenChange={setSignInOpen} />
      {!native && pricingOpen && (
        <Suspense fallback={null}>
          <PricingModal open={pricingOpen} onOpenChange={setPricingOpen} />
        </Suspense>
      )}
      <ImageRepositionDialog
        open={repositionOpen}
        sourceFile={originalImage}
        initialTransform={savedTransform ?? undefined}
        onConfirm={handleRepositionConfirm}
        onCancel={handleRepositionCancel}
      />
      <SupportChatButton hidden={status !== "idle" && status !== "ready"} />
    </div>
  );
};

export default Index;
