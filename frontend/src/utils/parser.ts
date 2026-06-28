import type { ParsedEntry } from '../types';

/** 解析多行标量值 */
function parseMultilineValue(lines: string[], startIndex: number): { value: string; endIndex: number } {
  const valueLines: string[] = [];
  let i = startIndex;
  for (; i < lines.length; i++) {
    const line = lines[i];
    // 缩进的行属于多行值
    if (line.startsWith('  ')) {
      valueLines.push(line.slice(2));
    } else {
      break;
    }
  }
  return { value: valueLines.join('\n').trimEnd(), endIndex: i - 1 };
}

/** 解析 YAML 风格块 (简易实现, 非完整 YAML 解析器) */
function parseYamlBlock(body: string): Record<string, unknown> {
  const lines = body.split('\n');
  const result: Record<string, unknown> = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimEnd();

    // 空行跳过
    if (!trimmed) continue;

    // 处理多行标量开始: key: |
    const multiMatch = trimmed.match(/^(\w+):\s+\|$/);
    if (multiMatch) {
      const key = multiMatch[1];
      const { value, endIndex } = parseMultilineValue(lines, i + 1);
      result[key] = value;
      i = endIndex;
      continue;
    }

    // 处理嵌套对象
    const nestedMatch = trimmed.match(/^(\w+):\s*$/);
    if (nestedMatch && i + 1 < lines.length && lines[i + 1].startsWith('  ')) {
      const key = nestedMatch[1];
      const nestedObj: Record<string, string> = {};
      i++;
      while (i < lines.length && lines[i].startsWith('  ')) {
        const subLine = lines[i].trim();
        const subMatch = subLine.match(/^(\w+):\s+(.*)$/);
        if (subMatch) {
          nestedObj[subMatch[1]] = subMatch[2].trim();
        }
        i++;
      }
      result[key] = nestedObj;
      i--;
      continue;
    }

    // 处理简单 key: value
    const simpleMatch = trimmed.match(/^(\w+):\s+(.*)$/);
    if (simpleMatch) {
      const key = simpleMatch[1];
      const value = simpleMatch[2].trim();
      // 尝试解析布尔/数字
      if (value === 'true') result[key] = true;
      else if (value === 'false') result[key] = false;
      else if (/^\d+$/.test(value)) result[key] = parseInt(value, 10);
      else result[key] = value;
      continue;
    }
  }

  return result;
}

/**
 * 解析导入文件内容
 * 按 -----BEGIN <TYPE>----- ... -----END <TYPE>----- 分割
 */
export function parseImportContent(content: string): ParsedEntry[] {
  const entries: ParsedEntry[] = [];
  const blockRegex = /-----BEGIN\s+(CARD|CHANCE)-----\n([\s\S]*?)-----END\s+\1-----/g;
  let match;

  while ((match = blockRegex.exec(content)) !== null) {
    const type = match[1] as 'CARD' | 'CHANCE';
    const body = match[2].trim();
    if (!body) continue;
    const data = parseYamlBlock(body);
    entries.push({ type, data });
  }

  return entries;
}

/**
 * 格式化卡片条目为导出文本
 */
export function formatCardEntry(card: {
  publicKey: string;
  privateKey?: string;
  title: string;
  content?: string;
  byline?: string;
  isPublic: boolean;
  uploaderIdentity?: string;
  uploaderSignature?: { role: string; signature: string };
  visitorIdentity?: string;
  visitorSignature?: { role: string; signature: string };
}): string {
  const lines: string[] = ['-----BEGIN CARD-----'];
  lines.push(`publicKey: ${card.publicKey}`);
  if (card.privateKey) lines.push(`privateKey: ${card.privateKey}`);
  lines.push(`title: ${card.title}`);
  if (card.content) {
    lines.push('content: |');
    lines.push(...card.content.split('\n').map((l) => `  ${l}`));
  }
  lines.push(`byline: ${card.byline || ''}`);
  lines.push(`isPublic: ${card.isPublic}`);
  if (card.uploaderIdentity) lines.push(`uploaderIdentity: ${card.uploaderIdentity}`);
  if (card.uploaderSignature) {
    lines.push('uploaderSignature:');
    lines.push(`  role: ${card.uploaderSignature.role}`);
    lines.push(`  signature: ${card.uploaderSignature.signature}`);
  }
  if (card.visitorIdentity) {
    lines.push(`visitorIdentity: ${card.visitorIdentity}`);
  }
  if (card.visitorSignature) {
    lines.push('visitorSignature:');
    lines.push(`  role: ${card.visitorSignature.role}`);
    lines.push(`  signature: ${card.visitorSignature.signature}`);
  }
  lines.push('-----END CARD-----');
  return lines.join('\n');
}

/**
 * 格式化机会条目为导出文本
 */
export function formatChanceEntry(chance: {
  identity: string;
  signature: string;
  used: boolean;
}): string {
  return [
    '-----BEGIN CHANCE-----',
    `identity: ${chance.identity}`,
    `signature: ${chance.signature}`,
    `used: ${chance.used}`,
    '-----END CHANCE-----',
  ].join('\n');
}

/**
 * 生成导出内容
 */
export function generateExportContent(
  cards: Array<{
    publicKey: string;
    privateKey?: string;
    title: string;
    content?: string;
    byline?: string;
    isPublic: boolean;
    uploaderIdentity?: string;
    uploaderSignature?: { role: string; signature: string };
    visitorIdentity?: string;
    visitorSignature?: { role: string; signature: string };
  }>,
  chances: Array<{
    identity: string;
    signature: string;
    used: boolean;
  }>
): string {
  const parts: string[] = [];

  for (const card of cards) {
    parts.push(formatCardEntry(card));
  }

  for (const chance of chances) {
    parts.push(formatChanceEntry(chance));
  }

  return parts.join('\n\n');
}
