import { TRPCError } from "@trpc/server";
import { enhancePrompt, type StylePreset } from "./kaiPromptEngine";

// The Gemini Developer API accepts image inputs and returns inlineData parts.
const model = "gemini-3.1-flash-image";
const endpoint =
  "https://generativelanguage.googleapis.com/v1beta/models/" + model;
const messages = {
  config:
    "The school’s image service is not configured. Ask an administrator to connect it.",
  billing: "Google requires payment for image generation (402). The DojoFlow credit balance is separate. Ask the administrator to check the Gemini project's billing and prepaid balance in Google AI Studio.",
  access:
    "The image provider rejected the school’s API key or access. Ask an administrator to check the key and billing.",
  quota:
    "The image provider’s quota or rate limit was reached. Try later or ask an administrator to check the plan.",
  unavailable: "The image model is unavailable. Try again later or use Design.",
  timeout: "The image request timed out. Check the library before retrying.",
  blocked:
    "The image provider declined this brief. Try a different scene or wording.",
  invalid:
    "The provider could not process this request. Check the brief and image format.",
  empty: "No artwork came back. Try a simpler description or another style.",
};
function fail(kind: keyof typeof messages, status?: number): never {
  console.warn("[KaiCreative] image request", kind, status ?? "-");
  throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "Kai Creative: " + messages[kind],
  });
}
export async function checkCreativeModel() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return;
  try {
    const r = await fetch(endpoint, {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(8000),
    });
    console.info("[KaiCreative] model lookup", model, r.status);
  } catch {
    console.warn("[KaiCreative] model lookup unavailable");
  }
}
export const isGreeting = (prompt: string) =>
  /\b(?:happy birthday|birthday (?:postcard|card|greeting)|greeting card|thank[ -]you card)\b/i.test(
    prompt
  );
// ── Size → Aspect Ratio map ───────────────────────────────────────────────────

export type ImageSize =
  | "instagram_post" // 1:1
  | "instagram_story" // 9:16
  | "facebook_ad" // 4:5
  | "flyer" // 3:4 (portrait)
  | "website_banner"; // 16:9

const SIZE_TO_ASPECT: Record<ImageSize, string> = {
  instagram_post: "1:1",
  instagram_story: "9:16",
  facebook_ad: "4:5",
  flyer: "3:4",
  website_banner: "16:9",
};

// ── Brand context ─────────────────────────────────────────────────────────────

export interface BrandContext {
  schoolName?: string | null;
  tagline?: string | null;
  phone?: string | null;
  website?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  logoUrl?: string | null; // URL of uploaded school logo
  accentColor?: string | null;
  address?: string | null;
}

async function callGenerateImages(
  prompt: string,
  aspectRatio: string,
  reference?: { data: string; mimeType: string }
): Promise<GenerateImageResult> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) fail("config");
  const parts: (
    { text: string } | { inlineData: { data: string; mimeType: string } }
  )[] = [{ text: prompt }];
  if (reference) {
    const data = reference.data.replace(
      /^data:image\/(?:jpeg|png|webp);base64,/i,
      ""
    );
    if (
      !/^image\/(?:jpeg|png|webp)$/.test(reference.mimeType) ||
      !data ||
      data.length > 11200000
    )
      fail("invalid");
    parts.push({ inlineData: { mimeType: reference.mimeType, data } });
  }
  const signal = AbortSignal.timeout(110000);
  try {
    const response = await fetch(endpoint + ":generateContent", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio },
        },
      }),
    });
    if (!response.ok) {
      const code = response.status;
      if (code === 429) fail("quota", code);
      if (code === 402) fail("billing", code);
      if ([401, 403].includes(code)) fail("access", code);
      if (code === 400) {
        const reason = await response.text();
        if (/api.key|API_KEY|billing|permission/i.test(reason))
          fail("access", code);
        fail("invalid", code);
      }
      fail("unavailable", code);
    }
    const result = await response.json();
    const candidate = result?.candidates?.[0];
    if (
      result?.promptFeedback?.blockReason ||
      /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|IMAGE_OTHER/.test(
        candidate?.finishReason ?? ""
      )
    )
      fail("blocked");
    for (const part of candidate?.content?.parts ?? []) {
      const image = part.inlineData;
      if (
        !part.thought &&
        typeof image?.data === "string" &&
        image.data &&
        /^image\/(png|jpeg|webp)$/.test(image.mimeType)
      ) {
        console.info("[KaiCreative] received image", model);
        return { imageBase64: image.data, mimeType: image.mimeType };
      }
    }
    fail("empty");
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    fail(signal.aborted ? "timeout" : "unavailable");
  }
}

// ── Generate image (text → image) ─────────────────────────────────────────────

export interface GenerateImageResult {
  imageBase64: string;
  mimeType: string;
}

export async function generateImage(
  prompt: string,
  size: ImageSize = "instagram_post",
  brand?: BrandContext,
  style?: StylePreset
): Promise<GenerateImageResult> {
  const aspectRatio = SIZE_TO_ASPECT[size];

  if (isGreeting(prompt)) {
    const greeting = [
      "Create a polished celebratory greeting card, not an advertisement. Use the requested key message verbatim as the only lettering. No calls to action, contact information or extra copy.",
      "When depicting children in martial arts, show a friendly supervised, non-contact practice with protective gear.",
      "Visual style: " +
        (style === "auto" || !style
          ? "warm, joyful editorial illustration"
          : style),
      "Palette inspiration: " +
        [brand?.primaryColor, brand?.secondaryColor].filter(Boolean).join(" "),
      prompt,
    ].join("\n");
    return callGenerateImages(greeting, aspectRatio);
  }
  // Run through the Kai Prompt Engine
  const enhancedPrompt = enhancePrompt({
    userPrompt: prompt,
    style: style ?? "auto",
    brand: brand
      ? {
          schoolName: brand.schoolName ?? undefined,
          primaryColor: brand.primaryColor ?? undefined,
          secondaryColor: brand.secondaryColor ?? undefined,
          accentColor: brand.accentColor ?? undefined,
          phone: brand.phone ?? undefined,
          website: brand.website ?? undefined,
          tagline: brand.tagline ?? undefined,
          address: brand.address ?? undefined,
          logoUrl: brand.logoUrl ?? undefined,
        }
      : undefined,
    size,
  });

  return callGenerateImages(enhancedPrompt, aspectRatio);
}

// ── Edit image (image + prompt → new image) ───────────────────────────────────

export interface EditImageResult {
  imageBase64: string;
  mimeType: string;
}

export async function editImage(
  prompt: string,
  _sourceImageBase64: string,
  _sourceMimeType: string = "image/png",
  size: ImageSize = "instagram_post",
  brand?: BrandContext,
  style?: StylePreset
): Promise<EditImageResult> {
  const aspectRatio = SIZE_TO_ASPECT[size];

  // Wrap the edit request in the prompt engine for consistent quality
  const editUserPrompt = `${prompt}

Apply the requested changes or style adjustments. Create a new high-quality marketing image.`;

  const enhancedPrompt = enhancePrompt({
    userPrompt: editUserPrompt,
    style: style ?? "auto",
    brand: brand
      ? {
          schoolName: brand.schoolName ?? undefined,
          primaryColor: brand.primaryColor ?? undefined,
          secondaryColor: brand.secondaryColor ?? undefined,
          accentColor: brand.accentColor ?? undefined,
          phone: brand.phone ?? undefined,
          website: brand.website ?? undefined,
          tagline: brand.tagline ?? undefined,
          address: brand.address ?? undefined,
          logoUrl: brand.logoUrl ?? undefined,
        }
      : undefined,
    size,
  });

  return callGenerateImages(enhancedPrompt, aspectRatio, {
    data: _sourceImageBase64,
    mimeType: _sourceMimeType,
  });
}

// ── Generate with logo (logo + prompt → branded image) ───────────────────────

export async function generateWithLogo(
  prompt: string,
  _logoBase64: string,
  _logoMimeType: string = "image/png",
  size: ImageSize = "instagram_post",
  brand?: BrandContext,
  style?: StylePreset
): Promise<EditImageResult> {
  const aspectRatio = SIZE_TO_ASPECT[size];

  const schoolName = brand?.schoolName ?? "the martial arts school";

  // Logo branding: the user has uploaded a logo. Describe it in the prompt
  // so Gemini incorporates the brand identity into the design.
  const logoUserPrompt = `${prompt}

This is a branded marketing design for ${schoolName}. The school logo has been uploaded — place it prominently at TOP CENTER of the design. The logo must be clearly visible, properly sized, and professionally integrated. Do NOT generate a fake or placeholder logo — use the school's actual branding identity.`;

  const enhancedPrompt = enhancePrompt({
    userPrompt: logoUserPrompt,
    style: style ?? "premium",
    brand: brand
      ? {
          schoolName: brand.schoolName ?? undefined,
          primaryColor: brand.primaryColor ?? undefined,
          secondaryColor: brand.secondaryColor ?? undefined,
          accentColor: brand.accentColor ?? undefined,
          phone: brand.phone ?? undefined,
          website: brand.website ?? undefined,
          tagline: brand.tagline ?? undefined,
          address: brand.address ?? undefined,
          logoUrl: brand.logoUrl ?? undefined,
        }
      : undefined,
    size,
  });

  return callGenerateImages(enhancedPrompt, aspectRatio, {
    data: _logoBase64,
    mimeType: _logoMimeType,
  });
}
