import { describe, expect, it } from "vitest";
import {
  createCharacterSchema,
  createProjectSchema,
  fieldErrorsFrom,
  generateSceneImagesSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProjectSchema,
} from "@tinytots/validation";

describe("registerSchema", () => {
  const valid = {
    name: "Asha Rao",
    email: "Asha@Example.com",
    password: "storytime1",
    confirmPassword: "storytime1",
  };

  it("accepts a valid registration and normalises the email", () => {
    const parsed = registerSchema.parse(valid);
    expect(parsed.email).toBe("asha@example.com");
    expect(parsed.name).toBe("Asha Rao");
  });

  it("rejects mismatched passwords with a field error", () => {
    const result = registerSchema.safeParse({ ...valid, confirmPassword: "different1" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrorsFrom(result.error).confirmPassword).toMatch(/do not match/i);
    }
  });

  it("requires a letter and a number in the password", () => {
    const result = registerSchema.safeParse({
      ...valid,
      password: "onlyletters",
      confirmPassword: "onlyletters",
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid email addresses", () => {
    expect(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  it("rejects a malformed token", () => {
    const result = resetPasswordSchema.safeParse({
      token: "short",
      password: "storytime1",
      confirmPassword: "storytime1",
    });
    expect(result.success).toBe(false);
  });
});

describe("project schemas", () => {
  it("applies defaults when only a title is given", () => {
    const parsed = createProjectSchema.parse({ title: "  The Little Cloud  " });
    expect(parsed).toMatchObject({
      title: "The Little Cloud",
      language: "en",
      aspectRatio: "16:9",
      resolution: "1080p",
    });
  });

  it("rejects an unsupported resolution or language", () => {
    expect(createProjectSchema.safeParse({ title: "Hello", resolution: "4k" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ title: "Hello", language: "xx" }).success).toBe(false);
  });

  it("allows partial updates but validates provided values", () => {
    expect(updateProjectSchema.safeParse({ status: "ARCHIVED" }).success).toBe(true);
    expect(updateProjectSchema.safeParse({ status: "DELETED" }).success).toBe(false);
  });
});

describe("character and image schemas", () => {
  it("requires a name and description for a character", () => {
    const parsed = createCharacterSchema.safeParse({
      projectId: "project_1",
      name: "  Milo  ",
      description: "  A curious fox.  ",
      appearance: "",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toMatchObject({
        name: "Milo",
        description: "A curious fox.",
        appearance: undefined,
      });
    }

    expect(
      createCharacterSchema.safeParse({ projectId: "project_1", name: "", description: "x" })
        .success,
    ).toBe(false);
  });

  it("treats blank image options as absent and validates the seed", () => {
    const parsed = generateSceneImagesSchema.parse({
      projectId: "project_1",
      sceneId: "scene_1",
      prompt: "",
      negativePrompt: "",
      seed: "",
    });
    expect(parsed.prompt).toBeUndefined();
    expect(parsed.negativePrompt).toBeUndefined();
    expect(parsed.seed).toBeUndefined();

    expect(
      generateSceneImagesSchema.safeParse({
        projectId: "project_1",
        sceneId: "scene_1",
        seed: "-1",
      }).success,
    ).toBe(false);
  });
});
