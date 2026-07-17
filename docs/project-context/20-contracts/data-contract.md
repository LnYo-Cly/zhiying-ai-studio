# M1 Data Contract

> Version: `v1`   
> Scope: M1 asset injection and video-generation task flow  
> Status: implementation-ready

## Contract Boundary

The canonical product model remains the TypeScript model in `web/lib/zhiying/asset-model.ts`.
This document defines the transport and persistence envelope around it. The backend must not
create a second character, scene, or reference-image schema.

The canonical input is `GenerationReferencePackage`, containing:

- the selected shot prompt, duration, and model preference;
- selected character and scene cards with their reference-image assets;
- optional loose references and continuity frames;
- unresolved reference IDs.

Provider-specific request fields belong behind the adapter and `ai4j` service boundary and never
in this contract. The adapter maps the canonical package to an `ai4j VideoService` request;
`ai4j` owns provider-specific HTTP and credentials.

## Generation Request

`POST /api/v1/generation-tasks` accepts:

```json
{
  "schemaVersion": "generation-request.v1",
  "projectId": "project_demo",
  "idempotencyKey": "shot_shot_01:round:1",
  "model": "seedance",
  "candidateCount": 3,
  "referencePackage": {
    "shot": {
      "id": "shot_01",
      "index": 1,
      "title": "雨夜天台回头",
      "prompt": "角色在护栏边回头，镜头缓慢推进。",
      "targetSeconds": 5,
      "modelPreference": "seedance"
    },
    "characters": [],
    "scene": {},
    "looseReferences": [],
    "continuity": {},
    "missingReferenceIds": []
  }
}
```

### Required validation

- `schemaVersion` must be `generation-request.v1`.
- `projectId`, `idempotencyKey`, shot ID, and prompt must be non-empty.
- `model` must be `seedance` or `kling`; `auto` is resolved by the caller before submission.
- `candidateCount` must be an integer from `1` through `4`.
- `targetSeconds` must be an integer from `1` through `15` for M1.
- `missingReferenceIds` must be empty. The service must reject the request before calling a
  provider when a referenced asset cannot be resolved.
- Reference IDs must be unique within the assembled package.
- Reference URIs are storage references or explicitly approved remote references. The server
  must not fetch arbitrary URLs without an allowlist/storage resolver.

## Generation Task

The service returns `202 Accepted` with this normalized task shape:

```json
{
  "schemaVersion": "generation-task.v1",
  "taskId": "gen_01J...",
  "projectId": "project_demo",
  "shotId": "shot_01",
  "model": "seedance",
  "status": "queued",
  "candidateCount": 3,
  "providerTaskId": null,
  "candidates": [],
  "error": null,
  "createdAt": "2026-07-17T00:00:00Z",
  "updatedAt": "2026-07-17T00:00:00Z",
  "completedAt": null
}
```

The client reads the same shape from `GET /api/v1/generation-tasks/{taskId}`. Provider response
formats are never returned as the primary task contract.

### Status values and transitions

```text
queued -> submitted -> running -> succeeded
queued -> cancelled
submitted -> failed | cancelled
running -> failed | cancelled | succeeded
```

Terminal states are `succeeded`, `failed`, and `cancelled`. A terminal task cannot transition
again. `providerTaskId` is opaque and may be absent until `submitted`.

### Candidate shape

Each completed candidate is normalized to:

```json
{
  "candidateId": "candidate_gen_01_a",
  "status": "succeeded",
  "videoUri": "storage://projects/project_demo/videos/gen_01_a.mp4",
  "thumbnailUri": "storage://projects/project_demo/frames/gen_01_a.jpg",
  "tailFrameUri": "storage://projects/project_demo/frames/gen_01_a-tail.jpg",
  "durationMs": 5000,
  "model": "seedance",
  "providerMetadata": {
    "providerTaskId": "opaque-provider-id"
  }
}
```

`providerMetadata` is diagnostic and must not be used by core workflow logic. A candidate may
omit `videoUri` while the provider is still processing, but a `succeeded` candidate must have a
playable `videoUri`; `tailFrameUri` is required before it can be linked as the next shot's
incoming frame.

## Idempotency and Persistence

- `idempotencyKey` is scoped to `projectId`.
- Repeating the same key with an equivalent normalized request returns the existing task.
- Reusing the key with a different request returns `409 generation_idempotency_conflict`.
- The server persists the normalized task, status transitions, provider task ID, candidates, and
  normalized error. Raw provider payloads are diagnostic-only and must not be required to render
  the client workflow.
- API keys and authorization headers are never persisted in this model or returned to the client.

## Error Envelope

All non-2xx responses use:

```json
{
  "error": {
    "code": "generation_invalid_reference",
    "message": "参考资产未解析：ref_missing",
    "retryable": false,
    "requestId": "req_01J..."
  }
}
```

Minimum stable error codes:

| HTTP | Code | Retryable | Meaning |
| --- | --- | --- | --- |
| 400 | `invalid_request` | no | malformed JSON or unsupported schema version |
| 401 | `provider_not_configured` | no | server-side provider credential is absent |
| 409 | `generation_idempotency_conflict` | no | key was reused with a different request |
| 422 | `generation_invalid_reference` | no | missing or disallowed reference asset |
| 429 | `provider_rate_limited` | yes | provider quota or rate limit |
| 502 | `provider_submission_failed` | maybe | provider rejected task creation |
| 504 | `provider_poll_timeout` | yes | provider did not finish within the task deadline |

## Compatibility Rules

1. Additive optional fields are backward-compatible.
2. Renaming a status, removing a field, or changing a field meaning requires a new schema version.
3. A provider adapter may reject unsupported reference types, but it must report a normalized
   error and never mutate the canonical reference package.
4. The workflow stores only normalized task/candidate data; provider payloads stay behind the
   adapter boundary.
