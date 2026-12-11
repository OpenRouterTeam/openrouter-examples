# OpenRouter: publish each route's facts in its /models listing

- Upstream platform: OpenRouter (`GET https://openrouter.ai/api/v1/models`); examples
  repo `OpenRouterTeam/openrouter-examples`.
- Deliverables: `server/` (a listing item as OpenRouter serves it —
  `id: "openai/gpt-6.1-sol"`, native members untouched — whose `describedby`
  carries the model-layer facts document
  `examples/facts/openai.gpt-6.1-sol.model.json` inline, contract H1-H4) and
  `client/check.py` (the reference client a consumer runs against that listing).
- Integration point (host side): the `/models` response builder, one descriptor per
  item, built from the route's own published facts (context, output cap, pricing
  overrides already travel this way). Publishing must not fail the listing (H5):
  an error drops the item's descriptor and logs a warning.
- Behavior (client side): decode `describedby` data, verify size and sha256 over
  the exact bytes, read `limit.context`/`limit.output` type-checked; any failure
  is a warning and behavior is unchanged (C1-C5), so existing consumers keep
  byte-identical listings.
- Verification: `check.py server/listing.json openai/gpt-6.1-sol` prints
  `{"model": "openai/gpt-6.1-sol", "layer": "model", "context": 1050000, "output": 128000}`
  with digest and size verified.

- Issue: https://github.com/OpenRouterTeam/openrouter-examples/issues/87
- Draft PR: https://github.com/OpenRouterTeam/openrouter-examples/pull/86
