# swiss-qrbill-validator

Zero-dependency MIT JavaScript validator and payload generator for **Swiss SIX Interbank Clearing ISO-20022 QR-Bills (`SPC 0200` v2.0)** — supporting `CHF` and `EUR` batches.

- **Live 100% Browser-Local Tool (`CSP: connect-src 'none'`, zero file upload)**: https://swiss-qrbill-batch.applecore-mcp.workers.dev/
- **License**: MIT (`v1.0.0`, zero external dependencies, Node 20+)

## Official SIX Rules Implemented

- **CH / LI IBAN Mod-97** checksum validation (21 characters)
- **QR-IBAN detection (`IID 30000–31999`)** and strict pairing enforcement:
  - QR-IBAN strictly requires a 27-digit `QRR` reference
  - Standard IBAN strictly requires `SCOR` (ISO 11649 Mod-97) or `NON` (rejects `QRR`)
- Official **Swiss Modulo-10 Recursive Check Digit** (`table = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5]`) for 27-digit QRR references
- Exact 31-line **SIX `SPC 0200` v2.0** CRLF payload builder + printable A6 slip HTML renderer

## Quick Start

```js
import { validateSwissIban, validateSwissQrr, validateScorRef } from './src/engine.js';

console.log(validateSwissIban('CH4431999123000889012')); // { valid: true, isQrIban: true, iid: 31999 }
console.log(validateSwissQrr('210000000003139471430009017')); // { valid: true, ... }
console.log(validateScorRef('RF18539007547034')); // { valid: true, ... }
```

## Run Tests

```bash
npm test
```

## Scope & Honest Boundaries

- Validates SIX SPC 0200 payloads, IBAN/QR-IBAN rules, and Mod-10/Mod-97 check digits offline without uploading invoice or member data under Swiss nDSG / FADP.
- Always scan a test slip with your Swiss bank's e-banking app before mass mailing.
