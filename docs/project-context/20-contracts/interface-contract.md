# M1 Interface Contract

> Version: `v1`  
> Scope: model-neutral video adapter and generation-task HTTP boundary  
> Status: implementation-ready

## Core Adapter Boundary

The core service owns validation, idempotency, task state, persistence, polling schedule, and
normalized results. A video adapter owns only translation to `ai4j VideoService` requests and
normalization of `ai4j` results. Provider HTTP is an ai4j concern.

```java
interface VideoGenerationAdapter {
    String model();
    AdapterCapabilities capabilities();
    SubmittedTask submit(GenerationRequest request, AdapterContext context);
    ProviderTaskStatus poll(String providerTaskId, AdapterContext context);
    NormalizedCandidate normalizeCandidate(ProviderCandidate candidate, AdapterContext context);
}
```

## ai4j Service Boundary

All model capabilities used by Zhiying, including video, are called through the user's
first-party `ai4j` SDK. Chatfire and official model endpoints are configured providers inside
ai4j, not dependencies of the Zhiying business layer.

The `VideoGenerationAdapter` may select a model and translate the canonical reference package,
but it must call `ai4j VideoService` rather than `WebClient`, Chatfire, or an official provider
endpoint directly. This keeps provider changes inside ai4j and lets the generation contract remain
model-neutral.

The exact Java package and reactive/imperative implementation are implementation choices. The
observable rules above are not optional.

### Adapter responsibilities

- Translate the canonical `GenerationReferencePackage` into an `ai4j VideoService` request.
- Resolve or upload approved reference URIs through the storage resolver used by ai4j.
- Submit one provider task per normalized generation task.
- Poll provider status and map it to `queued`, `submitted`, `running`, `succeeded`, `failed`, or
  `cancelled`.
- Normalize playable video, thumbnail, and tail-frame outputs.
- Map provider errors to the stable error envelope in `data-contract.md`.

### Core-service responsibilities

- Reject invalid or unresolved references before adapter invocation.
- Resolve `auto` model preference before selecting an adapter.
- Enforce candidate count, duration, idempotency, and task transition rules.
- Prevent duplicate provider submission for an idempotent request.
- Persist status transitions and normalized outputs.
- Never expose provider credentials or require provider-specific fields in the frontend.

## Adapter Capabilities

Capabilities are declarative and used for validation/UI hints, not as a license to send
unsupported fields:

```json
{
  "model": "seedance",
  "input": {
    "textPrompt": true,
    "imageReferences": true,
    "firstFrame": "declared-by-adapter",
    "lastFrame": "declared-by-adapter",
    "referenceVideo": "declared-by-adapter"
  },
  "limits": {
    "maxDurationSeconds": 15,
    "maxCandidates": 4
  }
}
```

`declared-by-adapter` means the adapter must verify the current provider/API support before
accepting that input. The core must not claim that Seedance or Kling support a reference video
just because the DirectorDesk can export one.

## HTTP API

### Create task

```text
POST /api/v1/generation-tasks
Content-Type: application/json
Idempotency-Key: <same value as request.idempotencyKey>
```

Body: `generation-request.v1` from `data-contract.md`.

Responses:

- `202`: normalized `generation-task.v1` with `status=queued`.
- `400`: malformed JSON or unsupported schema.
- `409`: idempotency key conflict.
- `422`: unresolved references, invalid duration/candidate count, or unsupported model input.
- `429`: provider quota/rate limit.

### Read task

```text
GET /api/v1/generation-tasks/{taskId}
```

Responses:

- `200`: normalized `generation-task.v1`.
- `404`: `generation_task_not_found`.
- `410`: optional only if task retention has expired; do not use for the M1 local workflow.

The frontend may poll this endpoint. The backend owns provider polling and may expose a
`Retry-After` header while the task is non-terminal.

## Provider Mapping

| Core operation | Adapter operation | Core output |
| --- | --- | --- |
| create generation task | `submit` -> `ai4j VideoService` | `submitted` + opaque provider task ID |
| refresh task | `poll` -> `ai4j VideoService` | normalized status and provider candidates |
| finalize candidate | `normalizeCandidate` | storage URIs and duration metadata |
| provider rejection | adapter error mapping | stable error code + retryability |

Seedance and Kling are separate adapters. Adding either adapter must not modify
`GenerationReferencePackage`, workflow edge semantics, or the generation-task HTTP schema.

## Security and Failure Rules

- Provider credentials exist only in ai4j/server configuration/environment.
- The browser never calls a provider endpoint directly.
- Arbitrary remote reference URLs are rejected unless the storage resolver allowlists them.
- Provider timeouts, rate limits, and transient 5xx errors are retryable; malformed references,
  unsupported input, and idempotency conflicts are not.
- Polling must stop at a bounded deadline and transition the task to `failed` with
  `provider_poll_timeout`; no infinite background loop is allowed.
- A provider response is not success until at least one playable candidate is normalized.

## Contract Acceptance

This contract is ready for implementation when a reviewer can verify that:

1. one canonical reference package enters the service unchanged;
2. adapter selection is model-based and private provider fields stay inside the adapter/ai4j boundary;
3. create/read task endpoints expose only normalized shapes;
4. duplicate idempotent submissions do not create duplicate provider tasks;
5. every provider failure maps to a stable error code and bounded task state.
