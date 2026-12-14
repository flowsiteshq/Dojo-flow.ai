import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { kaiCreativeRouter } from "./kaiCreativeRouter";
import { generateImage, editImage } from "./geminiImageService";
import type { TrpcContext } from "./_core/context";
vi.mock("./db", () => ({ getDb: async () => null }));
vi.mock("./schoolProfileDb", () => ({
  getSchoolProfile: async () => ({ businessName: "Test Dojo" }),
}));
vi.mock("./storage", () => ({
  storagePut: async () => {
    throw Error("Offline");
  },
}));
const api = kaiCreativeRouter.createCaller({
  user: { id: 2 },
  currentOrganizationId: 3,
  organizationRole: "owner",
} as TrpcContext);
const request = vi.fn();
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-only");
  vi.stubGlobal("fetch", request);
  request
    .mockReset()
    .mockImplementation(async () =>
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                { text: "ok" },
                { inlineData: { data: png, mimeType: "image/png" } },
              ],
            },
          },
        ],
      })
    );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("routes the completed birthday brief without inserting enrollment ads", async () => {
  const briefAnswers = {
    program: "kids sparring on a happy birthday postcard",
    audience: "Kids",
    content: "Happy Birthday",
  };
  const prompt =
    briefAnswers.program + "\nAudience: Kids\nInclude: Happy Birthday";
  const result = await api.generate({
    prompt,
    briefAnswers,
    style: "auto",
    size: "instagram_post",
  });
  expect(request).toHaveBeenCalledTimes(1);
  const [url, init] = request.mock.calls[0];
  expect(url).toMatch(/gemini-3.1-flash-image:generateContent$/);
  expect(url).not.toContain("test-only");
  const body = JSON.parse(init.body);
  expect(body.generationConfig.imageConfig.aspectRatio).toBe("1:1");
  expect(body.contents[0].parts[0].text).toContain(prompt);
  expect(body.contents[0].parts[0].text).not.toMatch(
    /register now|call now|free trial/i
  );
  expect(result.imageUrl).toBe("data:image/png;base64," + png);
  expect(result.savedToLibrary).toBe(false);
});
it("supplies reference image bytes for editing", async () => {
  await editImage("Use blue", png, "image/png", "instagram_story");
  const body = JSON.parse(request.mock.calls[0][1].body);
  expect(body.contents[0].parts[1].inlineData.data).toBe(png);
  expect(body.generationConfig.imageConfig.aspectRatio).toBe("9:16");
});
it.each([
  [402, "Google requires payment"],
  [429, "quota"],
  [403, "API key"],
  [404, "unavailable"],
  [503, "unavailable"],
] as const)("classifies provider status %s safely", async (status, label) => {
  request.mockResolvedValueOnce(new Response("private details", { status }));
  await expect(generateImage("A dojo")).rejects.toMatchObject({
    message: expect.stringContaining(label),
  });
  expect(request).toHaveBeenCalledTimes(1);
});
it("does not retry declined prompts", async () => {
  request.mockResolvedValueOnce(
    Response.json({ promptFeedback: { blockReason: "SAFETY" } })
  );
  await expect(generateImage("A dojo")).rejects.toThrow(/declined/);
  expect(request).toHaveBeenCalledTimes(1);
});
