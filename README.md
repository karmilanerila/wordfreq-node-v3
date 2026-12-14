# Packed-table top-10 word frequency

Entry for the make.fun bounty "Fastest Top-10 Word Frequency Sprint in Node".

![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)
![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/karmilanerila/wordfreq-node-v3/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/karmilanerila/wordfreq-node-v3/reward.svg)

## How it works

The input is lowercase a-z words separated by whitespace. A word of up to
eleven letters packs exactly into one Number in base 27 (each letter
contributes 1..26, so the packing is injective and the length is implicit;
27^11 < 2^53, so no precision is lost). Counting therefore needs no string
allocation per occurrence: one pass over the raw bytes builds the packed
key, and an open-addressing hash table in typed arrays holds the key, the
count, and the offset/length of the word's first occurrence.

Words longer than eleven letters switch to a rolling 32-bit hash for slot
placement, stored negated so it can never collide with a packed key, and
identity is always confirmed by comparing the actual bytes against the
stored first occurrence, so hash collisions cost a probe step and never
merge two different words.

The top ten is selected by first finding the tenth-highest count, then
keeping the lexicographically first words among those tied at that count,
which gives the required count-descending, byte-order-ascending answer.

Run as `node main.ts`; it reads the single file in `/input` (or
`$MAKEFUN_INPUT_DIR`) and writes the matching `.out` file to `/output` (or
`$MAKEFUN_OUTPUT_DIR`). Node.js standard library only, no network.

---

Built for [make.fun](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?ref=h379tqrk)
