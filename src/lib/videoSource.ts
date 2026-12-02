/**
 * Fetch a generated video into a same-origin blob: URL (so canvas reads aren't
 * tainted). Supabase signed URLs are fetched directly; legacy Runway CDN URLs
 * from old generations go through the video-proxy Edge Function.
 */
export async function fetchVideoBlob(videoUrl: string): Promise<string> {
  const isSupabaseUrl = videoUrl.includes("/storage/v1/object/") || videoUrl.startsWith("blob:");

  let response: Response;
  if (!isSupabaseUrl) {
    response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/video-proxy`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify({ url: videoUrl }),
    });
  } else {
    response = await fetch(videoUrl);
  }

  if (!response.ok) {
    let message = `Failed to fetch video: ${response.status}`;
    try {
      const data = await response.clone().json();
      if (data?.expired || response.status === 410) {
        message = "This video link has expired. Please regenerate from a fresh creation.";
      } else if (data?.error) {
        message = data.error;
      }
    } catch {
      if (response.status === 401 || response.status === 403 || response.status === 410) {
        message = "This video link has expired. Please regenerate from a fresh creation.";
      }
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/** Load a video element from a URL and resolve once its first frame is decodable. */
export function loadVideo(src: string): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.src = src;
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  return new Promise((resolve, reject) => {
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new Error("Failed to load video"));
  });
}
