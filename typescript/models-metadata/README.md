# models-metadata example: publish each route's facts in the listing

A runnable reference client for the [models-metadata](https://github.com/0xCopy/models-metadata)
contract, plus the host-side fixture it verifies against. A listing item may carry `describedby`
(OCI descriptors); the first `application/json` descriptor's inline `data` is the facts document
for that model (context window, output cap, modalities, limits). Native listing members are
untouched, and publishing must not fail the listing: an error drops the item's descriptor and
logs a warning (contract H5 in
[integrations/CONTRACT.md](https://github.com/0xCopy/models-metadata/blob/per-provider-capture/integrations/CONTRACT.md)).

## Host side in OpenRouter

One descriptor per `/models` item, built from the route's own published facts — the same
channel pricing overrides already travel. `server-listing.json` shows the exact wire shape
(`id: "openai/gpt-6.1-sol"`, native members as served, one inline descriptor);
`server-facts.json` is the decoded document.

## Run the client against it

    bun check.ts server-listing.json openai/gpt-6.1-sol
    # {"model":"openai/gpt-6.1-sol","layer":"model","context":1050000,"output":128000}

`check.ts` decodes the descriptor, verifies size and sha256 over the exact bytes, and reads
`limit.context`/`limit.output` type-checked. Any failure is a warning and exit 0 — consumers
without the integration keep byte-identical listings.

Files: `check.ts` (client), `server-listing.json` + `server-facts.json` (host side, contract
H1-H4), `grammar.v0.paths.tsv` (the v0 grammar a fuller checker validates keys against).
Spec: https://github.com/0xCopy/models-metadata

## Generated from Arazzo

`effective.json` is generated, not hand-written: `scripts/resolve.py` in the spec repo resolves
the `api` workflow of `arazzo/openai/arazzo.json` statically (facts documents only, no network)
into the merged layers a client adapter reads first (`jq '.effective.limit' effective.json`).
