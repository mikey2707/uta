import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { encodeWav, decodeWav } from '../engines/audio-dsp';
import { flattenJson, minifyJson, sortJsonKeys, jsonToTypeScript } from '../engines/code-formatters';
import { rgbToHsl, hslToRgb } from '../engines/color-css-svg';
import { parseCsvData, unparseCsvData, analyzeCsv } from '../engines/csv-json-engine';
import { isLeapYear, daysInMonth, parseDateYmd } from '../engines/datetime-qr-random';
import { chmodFromPermissions, inspectCronExpression, computeTextDiff, validateGitBranchName } from '../engines/dev-utilities';
import { calculateBreakEven, calculateCommission, calculateConversionRate } from '../engines/document-pdf-gen';
import { encodeBase64, decodeBase64, encodeBase32 } from '../engines/encoding-base';
import { calculateLoan, calculateMortgage, convertAmountToWords } from '../engines/finance-calculators';
import { computeAspectRatioLabel, computeMegapixels, formatToMime } from '../engines/image-convert';
import { createPixelBuffer, rgbToHex, applyBoxBlur } from '../engines/image-filters';
import { removeDuplicateLines, removeEmptyLines, reverseLines, addLineNumbers } from '../engines/markdown-latex';
import { evaluateExpression, gcdNumber, lcmBigInt, calculateBmi } from '../engines/math-calculators';
import { calculateIpv4Subnet, parseIpv4ToInt, intToIpv4 } from '../engines/network-http';
import { generateSamplePdf, mergePdfs, inspectPdfMetadata, parsePageRange } from '../engines/pdf-assembly';
import { createZipFromEntries } from '../engines/pdf-convert';
import { protectPdf } from '../engines/pdf-inspect-crypto';
import { encryptText, decryptText } from '../engines/security-crypto';
import { countWords, countCharacters, countSentences } from '../engines/text-analyze';
import { toCamelCase, toPascalCase, toSnakeCase, toKebabCase } from '../engines/text-transform';
import { convertUnitValue, convertNumberBase } from '../engines/unit-converters';
import { encodeRgbaToPng } from '../engines/video-gif';
import { detectMagicBytes, inspectZipArchive } from '../engines/zip-binary-engine';

describe('Real runtime tests across all 12 tool categories', () => {
  it('PDF engines: generate, inspect metadata, merge, parse page ranges, and password-protect PDF', async () => {
    const pdf1 = await generateSamplePdf();
    const meta1 = await inspectPdfMetadata(pdf1);
    expect(meta1.pageCount).toBeGreaterThanOrEqual(2);

    const doc2 = await PDFDocument.create();
    doc2.addPage([400, 400]);
    const pdf2 = await doc2.save();

    const merged = await mergePdfs([
      { bytes: pdf1 },
      { bytes: pdf2 }
    ]);
    const mergedMeta = await inspectPdfMetadata(merged);
    expect(mergedMeta.pageCount).toBe(meta1.pageCount + 1);

    expect(parsePageRange('1-2, 3', 3).indices).toEqual([0, 1, 2]);

    const encrypted = await protectPdf(pdf1, 'secret', { ownerPassword: 'owner' });
    expect(encrypted.byteLength).toBeGreaterThan(200);
  });

  it('Images & Video/GIF engines: pixel filters, box blur, RGBA-to-PNG encoding, aspect ratio', () => {
    expect(computeAspectRatioLabel(1920, 1080)).toContain('16:9');
    expect(computeMegapixels(1920, 1080)).toContain('2.07');
    expect(formatToMime('webp')).toBe('image/webp');
    expect(rgbToHex(124, 58, 237).toLowerCase()).toBe('#7c3aed');

    const buf = createPixelBuffer(8, 8);
    for (let i = 0; i < buf.data.length; i += 4) {
      buf.data[i] = 124;
      buf.data[i + 1] = 58;
      buf.data[i + 2] = 237;
      buf.data[i + 3] = 255;
    }
    const blurred = applyBoxBlur(buf, 1);
    expect(blurred.width).toBe(8);
    expect(blurred.height).toBe(8);

    const pngBytes = encodeRgbaToPng(buf.data, 8, 8);
    expect(pngBytes[0]).toBe(0x89);
    expect(pngBytes[1]).toBe(0x50);
    expect(detectMagicBytes(pngBytes)).toBeTruthy();
  });

  it('Audio DSP engine: encode & decode WAV PCM buffer cleanly', () => {
    const sampleRate = 8000;
    const ch = new Float32Array(800);
    for (let i = 0; i < ch.length; i++) {
      ch[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
    }
    const wavBytes = encodeWav({ sampleRate, channels: [ch] }, 16);
    expect(wavBytes.byteLength).toBeGreaterThan(1600);
    const decoded = decodeWav(wavBytes);
    expect(decoded.sampleRate).toBe(sampleRate);
    expect(decoded.channels.length).toBe(1);
    expect(decoded.channels[0].length).toBe(800);
  });

  it('Data & CSV/JSON engines: parse, analyze, unparse CSV & JSON utilities', () => {
    const csv = 'name,role,score\nAlice,Engineer,95\nBob,Designer,88';
    const parsed = parseCsvData(csv);
    expect(parsed.rows.length).toBe(2);
    const analysis = analyzeCsv(csv);
    expect(analysis.rowCount).toBe(2);
    expect(unparseCsvData(parsed.headers, parsed.rows)).toContain('Alice');

    expect(flattenJson('{"a":{"b":1,"c":2}}')).toContain('a.b');
    expect(minifyJson('{ "b": 1, "a": 2 }')).toBe('{"b":1,"a":2}');
    expect(sortJsonKeys('{"z":1,"a":2}')).toContain('"a"');
    expect(jsonToTypeScript('{"id":1,"active":true}')).toContain('export interface');
  });

  it('Developer & Network engines: chmod, cron, diff, git branch, IPv4 subnetting', () => {
    const perm = chmodFromPermissions({
      special: { setuid: false, setgid: false, sticky: false },
      owner: { read: true, write: true, execute: true },
      group: { read: true, write: false, execute: true },
      other: { read: true, write: false, execute: true }
    });
    expect(perm.octal3).toBe('755');
    expect(inspectCronExpression('0 9 * * 1-5').valid).toBe(true);
    const diff = computeTextDiff('hello\nworld', 'hello\nunified');
    expect(diff).toBeTruthy();
    expect(validateGitBranchName('feat/liquid-glass').valid).toBe(true);
    expect(validateGitBranchName('bad branch..name').valid).toBe(false);

    const ipInt = parseIpv4ToInt('192.168.1.10');
    expect(intToIpv4(ipInt!)).toBe('192.168.1.10');
    const subnet = calculateIpv4Subnet('192.168.1.10/24');
    expect(subnet?.networkAddress).toBe('192.168.1.0');
    expect(subnet?.usableHosts).toBe(254);
  });

  it('Security & Encoding engines: AES-GCM encrypt/decrypt, Base64, Base32', async () => {
    const cipher = await encryptText('Top secret payload', 'strong-pass-123');
    const plain = await decryptText(cipher.ciphertext, 'strong-pass-123');
    expect(plain.plaintext).toBe('Top secret payload');

    const b64 = encodeBase64('Unified Tools!');
    expect(decodeBase64(b64)).toBe('Unified Tools!');
    expect(encodeBase32('hello')).toBe('NBSWY3DP');
  });

  it('Text & Markdown engines: case transforms, word/char counters, line tools', () => {
    expect(toCamelCase('unified tools app')).toBe('unifiedToolsApp');
    expect(toPascalCase('unified tools app')).toBe('UnifiedToolsApp');
    expect(toSnakeCase('UnifiedToolsApp')).toBe('unified_tools_app');
    expect(toKebabCase('UnifiedToolsApp')).toBe('unified-tools-app');

    expect(countWords('Hello unified tools world').total).toBe(4);
    expect(countCharacters('abc').total).toBe(3);
    expect(countSentences('First sentence. Second sentence!').total).toBe(2);
    expect(removeDuplicateLines('a\nb\na').output).toBe('a\nb');
    expect(removeEmptyLines('a\n\nb').output).toBe('a\nb');
    expect(reverseLines('1\n2\n3')).toBe('3\n2\n1');
    expect(addLineNumbers('x\ny')).toContain('1');
  });

  it('Design, Math, Finance, Business, Date & Unit Converter engines', () => {
    const hsl = rgbToHsl({ r: 124, g: 58, b: 237, a: 1 });
    const back = hslToRgb(hsl);
    expect(Math.abs(back.r - 124)).toBeLessThanOrEqual(2);

    expect(evaluateExpression('(12 + 8) * 3 - 5').value).toBe(55);
    expect(gcdNumber(48, 18)).toBe(6);
    expect(lcmBigInt(12n, 18n)).toBe(36n);
    expect(calculateBmi(75, 180).bmi).toBeCloseTo(23.1, 1);

    expect(calculateLoan({ principal: 10000, annualRatePercent: 5, termMonths: 12 }).periodicPayment).toBeGreaterThan(800);
    expect(calculateMortgage({ homePrice: 300000, downPayment: 60000, annualRatePercent: 6, termYears: 30 }).monthlyPrincipalAndInterest).toBeGreaterThan(1400);
    expect(convertAmountToWords('125', { currency: 'USD' }).words.toLowerCase()).toContain('one hundred');

    expect(calculateBreakEven(1000, 10, 30).breakEvenUnits).toBe(50);
    expect(calculateCommission(5000, 0, 'flat', 10, []).commissionEarned).toBe(500);
    expect(calculateConversionRate(500, 25, 40)).toBeTruthy();

    expect(isLeapYear(2024)).toBe(true);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(parseDateYmd('2026-12-10')).toBeTruthy();

    expect(convertUnitValue(100, 'temperature', 'C', 'F')).toBeCloseTo(212, 1);
    expect(convertNumberBase('255', 10, 16)).toBeTruthy();
  });

  it('Files & ZIP engine: pack and inspect ZIP archives in memory', async () => {
    const zipped = createZipFromEntries([
      { name: 'hello.txt', bytes: new TextEncoder().encode('Hello ZIP!') },
      { name: 'data.json', bytes: new TextEncoder().encode('{"ok":true}') }
    ]);
    const inspected = inspectZipArchive(zipped);
    expect(inspected.entries.length).toBe(2);
    expect(inspected.entries.map((e) => e.name)).toContain('hello.txt');
  });
});
