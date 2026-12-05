# AI providers

`packages/ai-core` defines the provider contracts the studio uses for the whole
pipeline. Phase 4 ships **four mock providers plus real connectors for script
(Gemini, Ollama), images (local ComfyUI) and narration (local Piper)**. Video
remains mock-only and never produces a file.

## Non-negotiable rules

1. **No fake success.** A mock result is always labelled as a mock and never
   writes a file path or claims a real generation.
2. **No silent fallback.** Selecting an unconfigured or unimplemented provider
   throws `ProviderUnavailableError` with an explanation. It never returns mock
   data behind the user's back.
3. **Secrets stay server-side.** Provider keys live in environment variables;
   they are never sent to the browser or stored in the database.
4. **Zero budget by default.** The default selection is `mock`. No paid API is
   called unless an operator explicitly configures a real provider.
5. **Usage is recorded.** Every script, image, voice and animation attempt
   writes a `UsageLog` row with provider, status, units and safe metadata.

## Interfaces

| Interface | Method | Returns |
| --- | --- | --- |
| `ScriptProvider` | `generateScript(request)` | Scenes (narration, visual prompt, duration) + metadata |
| `ImageProvider` | `generateImage(request)` | Image candidates with optional preview and nullable `filePath` |
| `VideoProvider` | `generateVideo(request)` | Video result with nullable `filePath` |
| `VoiceProvider` | `generateVoice(request)` | Audio with nullable `audioPath`, optional inline `audioDataUri`, duration |

Every result carries `meta` with at least `provider`, `model`, `isMock`,
`simulated`, `durationMs` and a human-readable `note`.

## Mock behaviour

| Mock | What it does | What it never does |
| --- | --- | --- |
| Script | Produces 3–12 deterministic scenes from a seeded prompt, with narration and visual prompts that explicitly say “no text” | Call an LLM |
| Image | Returns 2 deterministic SVG data-URI placeholders stamped `MOCK PREVIEW` | Write an image file or pretend to be artwork |
| Video | Returns a simulated result with `videoPath: null` and a short clip duration | Encode or return a video file |
| Voice | Returns a real PCM Wave tone whose length follows the text, as a labelled `audioDataUri` | Produce intelligible speech or call a TTS model |

Determinism comes from `packages/ai-core/src/mock/deterministic.ts` (string hash
+ seeded selection), so the same request yields the same placeholder. That makes
tests stable and avoids the impression of random “AI magic”.

## Real script connectors (Phase 2)

### Google Gemini

- Enable with `GEMINI_API_KEY` and set `AI_SCRIPT_PROVIDER=gemini`.
- Model: `GEMINI_MODEL` (default `gemini-2.0-flash`).
- Endpoint: `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`.
- Uses a strict response schema and a system instruction for age-appropriate,
  text-free 2D animation prompts.
- The prompt leaves your server and is subject to Google's terms and limits.
- The free tier is rate-limited by Google; a 429 or 5xx becomes a visible
  provider error, not a fake success.

### Ollama (local)

- Enable with `OLLAMA_BASE_URL` (for example `http://localhost:11434`) and set
  `AI_SCRIPT_PROVIDER=ollama`.
- Model: `OLLAMA_MODEL` (default `llama3.1`); pull it first with
  `ollama pull llama3.1`.
- Endpoint: `POST <baseUrl>/api/chat` with `stream: false` and `format: "json"`.
- No per-token cost and no data leaves your machine, but it needs capable local
  hardware and the server must be running.
- Timeout defaults to 120 seconds for local generation.

Both connectors:

- validate and normalise model output before anything is saved;
- reject empty or malformed scene lists instead of showing a success state;
- map HTTP, timeout and network failures to typed `ProviderError`s;
- log success and failure to `UsageLog`;
- never log API keys or request headers.

## Real image connector (Phase 3)

### ComfyUI (local)

- Enable with `COMFYUI_BASE_URL` (for example `http://127.0.0.1:8188`),
  `COMFYUI_WORKFLOW_JSON` and `AI_IMAGE_PROVIDER=comfyui`.
- The workflow is an API-format export from ComfyUI stored as one line of JSON.
  Tokens `{{PROMPT}}`, `{{NEGATIVE_PROMPT}}`, `{{WIDTH}}`, `{{HEIGHT}}` and
  `{{SEED}}` are substituted into every workflow value before queueing.
- Flow: `POST /prompt` queues the workflow, the connector polls
  `GET /history/<prompt_id>`, then downloads each image from `GET /view`.
- Downloaded images are decoded, written to `STORAGE_DIR` and served through the
  authenticated `/api/media/image/<id>` route. The provider never exposes the
  ComfyUI origin to the browser.
- Workflow JSON is validated at startup; a missing URL or workflow fails loudly
  with `ProviderUnavailableError` instead of falling back to mocks.
- **Honest status:** the connector is implemented and unit-tested, but it has not
  been verified against a live ComfyUI server on this machine. Treat it as
  “configured, not connectivity-verified” until you run it with your own server.
- Requires a CUDA-class GPU for reasonable speed; all prompts and images stay on
  your hardware.

## Real voice connector (Phase 4)

### Piper (local)

- Enable with `PIPER_BINARY_PATH`, a voice model via `PIPER_VOICE_MODEL` (one
  model) or `PIPER_VOICES` (a JSON map of voice id → absolute `.onnx` path), and
  `AI_VOICE_PROVIDER=piper`.
- Example: `PIPER_VOICES='{"piper-amy":"/models/amy.onnx","piper-bob":"/models/bob.onnx"}'`.
- The connector spawns the Piper CLI with `--model` and `--output_file`, writes
  the narration text to stdin, then reads and stores the produced Wave file.
  Timeouts and non-zero exits become typed `ProviderError`s.
- Generated files are written to `STORAGE_DIR/voiceovers/…` and served through
  the authenticated `/api/media/voiceover/<id>` route. Temporary Piper files are
  removed after the durable copy is written.
- Voice ids are exposed to the character library only when their model paths are
  configured; an unconfigured selection fails loudly.
- **Honest status:** the connector is implemented and unit-tested with an
  injected runner, but it has not been run against a real Piper binary or voice
  model on this machine. Treat it as “configured, not connectivity-verified”.

### Mock narration

The default mock returns a real PCM Wave file, but it is a soft pulsed tone, not
speech. Its duration tracks the estimated reading time so timeline timing can be
tested. Every take is labelled “Mock tone” in the project, voice page and
timeline, and its metadata says the audio is not speech.

## Music and sound effects

The Phase 4 sound library is **original local synthesis**, not licensed music and
not AI-generated audio. `packages/ai-core/src/audio/wav.ts` writes short 16-bit
PCM Wave patterns (arpeggios, chords, plucks, chimes, sweeps and pops) to
`STORAGE_DIR/audio/…`. Each project can attach up to six music tracks and twelve
sound effects; duplicate tracks are rejected. The render worker mixes the first
music track under narration at low volume. Sound effects are not placed on the
timeline yet.

## Provider matrix

The registry (`describeProviders`) reports configuration state without making
network calls. It is rendered on the landing page, settings and roadmap.

| ID | Kind | Phase | Required env | State |
| --- | --- | --- | --- | --- |
| `mock` | script/image/video/voice | 1 | — | Available, labelled |
| `gemini` | script | 2 | `GEMINI_API_KEY` | Available when configured |
| `ollama` | script | 2 | `OLLAMA_BASE_URL` | Available when configured |
| `comfyui` | image | 3 | `COMFYUI_BASE_URL`, `COMFYUI_WORKFLOW_JSON` | Available when configured; not verified on this machine |
| `piper` | voice | 4 | `PIPER_BINARY_PATH`, `PIPER_VOICE_MODEL` or `PIPER_VOICES` | Available when configured; not verified on this machine |
| `mock` (voice) | voice | 4 | — | Available; labelled tone, not speech |

Selection is controlled by `AI_SCRIPT_PROVIDER`, `AI_IMAGE_PROVIDER`,
`AI_VIDEO_PROVIDER` and `AI_VOICE_PROVIDER`. For script, valid values are
`mock`, `gemini` and `ollama`. For images, valid values are `mock` and
`comfyui`. For voice, valid values are `mock` and `piper`. Video accepts only
`mock`. Any other value fails loudly.

`availability: "available"` for a real provider means “configured”, not
“verified reachable”. A request can still fail, and the UI shows the real error.

## Usage logging

`UsageLog` records `kind`, `provider`, `status`, `units`, `costCents` and a small
`metadataJson` payload (model, mock flag, scene/image count, duration). Script,
image, voice and animation attempts are logged, including failures. Prompts are
not stored in usage logs. The dashboard reads aggregate units and events.

## Optional integrations

- **ComfyUI** — local Stable Diffusion workflow server for images. Implemented
  in Phase 3; requires a GPU and a live server to verify. Assets stay on your
  machine.
- **Piper** — local neural TTS binary with downloadable voice models.
  Implemented in Phase 4; requires a local binary and model files to verify.
- **FFmpeg/FFprobe** — external binaries used by the render worker for real
  H.264/AAC MP4 export. Probed for readiness; a missing binary fails render jobs
  explicitly instead of producing a placeholder.

## Adding a real connector

1. Implement the relevant interface in `packages/ai-core/src/providers/<id>.ts`.
2. Add it to `describeProviders` and to the registry constructor, gated on its
   configuration.
3. Keep the `isMock: false` descriptor and an honest `reason` when it cannot run.
4. Add timeout, retry and error mapping (`ProviderUnavailableError`,
   `ProviderError`).
5. Write tests with a mocked HTTP layer; never hit a paid API in CI.
6. Record usage through `UsageLog` (kind, provider, status, units, cost) and
   show it in the UI.
7. Update this document and the roadmap; remove “not implemented” claims only
   when the path is tested end-to-end.

## Cost and privacy notes

- Mock providers have zero cost and make no network requests.
- Gemini may charge per request beyond its free tier; keep keys out of version
  control and monitor `UsageLog`.
- Ollama keeps prompts on your hardware at the cost of compute and setup effort.
- Never log prompts containing personal data without a retention policy.
